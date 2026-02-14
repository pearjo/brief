# frozen_string_literal: true

require 'sinatra/base'
require 'json'
require 'securerandom'
require 'tmpdir'
require 'open3'
require 'fileutils'

class LetterApp < Sinatra::Base
  set :port, 4567
  set :bind, '0.0.0.0'
  set :public_folder, File.join(__dir__, 'public')
  set :views, File.join(__dir__, 'views')

  DATA_DIR = File.join(__dir__, 'data')
  TEMPLATE_PATH = File.join(__dir__, 'template.tex')

  LETTER_FIELDS = %w[
    fromname fromaddress fromphone fromemail
    recipient subject opening body closing enclosures signature
  ].freeze

  helpers do
    def data_dir
      FileUtils.mkdir_p(DATA_DIR)
      DATA_DIR
    end

    def load_letter(id)
      path = File.join(data_dir, "#{id}.json")
      return nil unless File.exist?(path)
      JSON.parse(File.read(path))
    end

    def save_letter(id, fields)
      letter = { 'id' => id, 'updated_at' => Time.now.iso8601 }
      LETTER_FIELDS.each { |f| letter[f] = fields[f].to_s }
      File.write(File.join(data_dir, "#{id}.json"), JSON.pretty_generate(letter))
      letter
    end

    def all_letters
      Dir.glob(File.join(data_dir, '*.json')).map do |f|
        JSON.parse(File.read(f))
      end.sort_by { |l| l['updated_at'] || '' }.reverse
    end

    def escape_latex(text)
      return '' if text.nil? || text.empty?
      # Preserve intentional LaTeX commands by replacing only dangerous bare chars
      text
        .gsub('\\', '\textbackslash{}')
        .gsub(/(?<!\\textbackslash)\{/, '\\{')
        .gsub(/(?<!\\textbackslash)\}/, '\\}')
        .gsub('&', '\\&')
        .gsub('%', '\\%')
        .gsub('$', '\\$')
        .gsub('#', '\\#')
        .gsub('_', '\\_')
        .gsub('~', '\\textasciitilde{}')
        .gsub('^', '\\textasciicircum{}')
    end

    def prepare_latex_field(text, multiline: false)
      return '' if text.nil? || text.empty?
      if multiline
        text.gsub("\r\n", "\n").gsub("\r", "\n").gsub("\n", " \\\\\\\\ ")
      else
        text
      end
    end

    def build_tex(fields)
      template = File.read(TEMPLATE_PATH)

      fromname    = fields['fromname'].to_s
      fromaddress = prepare_latex_field(fields['fromaddress'].to_s, multiline: true)
      fromphone   = fields['fromphone'].to_s
      fromemail   = fields['fromemail'].to_s
      recipient   = prepare_latex_field(fields['recipient'].to_s, multiline: true)
      subject     = fields['subject'].to_s
      opening     = fields['opening'].to_s
      body        = fields['body'].to_s.gsub("\r\n", "\n").gsub("\r", "\n")
      closing     = fields['closing'].to_s
      enclosures  = fields['enclosures'].to_s
      signature   = fields['signature'].to_s
      signature   = fromname if signature.empty?

      tex = template.dup
      tex.sub!("\\setkomavar{fromname}{}",    "\\setkomavar{fromname}{#{fromname}}")
      tex.sub!("\\setkomavar{fromaddress}{}", "\\setkomavar{fromaddress}{#{fromaddress}}")
      tex.sub!("\\setkomavar{fromphone}{}",   "\\setkomavar{fromphone}{#{fromphone}}")
      tex.sub!("\\setkomavar{fromemail}{}",   "\\setkomavar{fromemail}{#{fromemail}}")
      tex.sub!("\\setkomavar{signature}{}",   "\\setkomavar{signature}{#{signature}}")
      tex.sub!("\\begin{letter}{}",           "\\begin{letter}{#{recipient}}")
      tex.sub!("\\setkomavar{subject}{}",     "\\setkomavar{subject}{#{subject}}")
      tex.sub!("\\opening{}",                 "\\opening{#{opening}}")

      # Insert body between opening and closing
      tex.sub!("\\closing{Mit freundlichen Grüßen}", "#{body}\n\n  \\closing{#{closing}}")

      # Handle enclosures
      if enclosures.strip.empty?
        tex.sub!("% \\encl{}", '')
      else
        tex.sub!("% \\encl{}", "\\encl{#{enclosures}}")
      end

      tex
    end

    def compile_pdf(fields)
      tex_content = build_tex(fields)

      Dir.mktmpdir do |dir|
        tex_path = File.join(dir, 'letter.tex')
        File.write(tex_path, tex_content)

        # Run pdflatex twice for references
        2.times do
          stdout, stderr, status = Open3.capture3(
            'pdflatex', '-interaction=nonstopmode', '-halt-on-error', 'letter.tex',
            chdir: dir
          )
          unless status.success?
            log_path = File.join(dir, 'letter.log')
            log_content = File.exist?(log_path) ? File.read(log_path) : stderr
            return { error: true, log: log_content }
          end
        end

        pdf_path = File.join(dir, 'letter.pdf')
        if File.exist?(pdf_path)
          { error: false, pdf: File.binread(pdf_path) }
        else
          { error: true, log: 'PDF file was not generated.' }
        end
      end
    end

    def fields_from_params
      h = {}
      LETTER_FIELDS.each { |f| h[f] = params[f].to_s }
      h
    end
  end

  # --- Routes ---

  get '/' do
    redirect '/letters'
  end

  get '/letters' do
    @letters = all_letters
    erb :letters
  end

  get '/letters/new' do
    @letter = {}
    LETTER_FIELDS.each { |f| @letter[f] = '' }
    @letter['closing'] = 'Mit freundlichen Grüßen'
    @letter['opening'] = 'Sehr geehrte Damen und Herren,'
    erb :editor
  end

  get '/letters/:id' do
    @letter = load_letter(params[:id])
    halt 404, 'Letter not found' unless @letter
    erb :editor
  end

  post '/letters' do
    id = SecureRandom.uuid
    letter = save_letter(id, fields_from_params)
    content_type :json
    JSON.generate(letter)
  end

  put '/letters/:id' do
    existing = load_letter(params[:id])
    halt 404, 'Letter not found' unless existing
    letter = save_letter(params[:id], fields_from_params)
    content_type :json
    JSON.generate(letter)
  end

  delete '/letters/:id' do
    path = File.join(data_dir, "#{params[:id]}.json")
    halt 404, 'Letter not found' unless File.exist?(path)
    File.delete(path)
    content_type :json
    JSON.generate({ deleted: true })
  end

  post '/letters/:id/compile' do
    letter = load_letter(params[:id])
    halt 404, 'Letter not found' unless letter
    result = compile_pdf(letter)
    if result[:error]
      status 422
      content_type :text
      result[:log]
    else
      content_type 'application/pdf'
      attachment "letter-#{params[:id]}.pdf"
      result[:pdf]
    end
  end

  post '/compile' do
    result = compile_pdf(fields_from_params)
    if result[:error]
      status 422
      content_type :text
      result[:log]
    else
      content_type 'application/pdf'
      result[:pdf]
    end
  end

  run! if app_file == $PROGRAM_NAME
end
