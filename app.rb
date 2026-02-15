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
    fromname fromaddress fromphone fromemail yourref
    recipient subject opening body closing enclosures signature
  ].freeze

  UPLOADS_DIR = File.join(DATA_DIR, 'uploads')

  AUTHOR_FIELDS = %w[fromname fromaddress fromphone fromemail].freeze
  AUTHORS_PATH = File.join(DATA_DIR, 'authors.json')

  helpers do
    def data_dir
      FileUtils.mkdir_p(DATA_DIR)
      DATA_DIR
    end

    # --- Authors ---

    def load_authors
      return [] unless File.exist?(AUTHORS_PATH)
      JSON.parse(File.read(AUTHORS_PATH))
    rescue JSON::ParserError
      []
    end

    def save_authors(authors)
      FileUtils.mkdir_p(DATA_DIR)
      File.write(AUTHORS_PATH, JSON.pretty_generate(authors))
    end

    def find_author(id)
      load_authors.find { |a| a['id'] == id }
    end

    # --- Letters ---

    def load_letter(id)
      path = File.join(data_dir, "#{id}.json")
      return nil unless File.exist?(path)
      JSON.parse(File.read(path))
    end

    def letter_uploads_dir(letter_id)
      dir = File.join(UPLOADS_DIR, letter_id)
      FileUtils.mkdir_p(dir)
      dir
    end

    def save_letter(id, fields)
      letter = { 'id' => id, 'updated_at' => Time.now.iso8601 }
      LETTER_FIELDS.each { |f| letter[f] = fields[f].to_s }
      # Preserve existing attachments list, will be updated by upload/delete routes
      existing = load_letter(id)
      letter['attachments'] = existing ? (existing['attachments'] || []) : []
      File.write(File.join(data_dir, "#{id}.json"), JSON.pretty_generate(letter))
      letter
    end

    def all_letters
      Dir.glob(File.join(data_dir, '*.json')).reject { |f| f == AUTHORS_PATH }.map do |f|
        JSON.parse(File.read(f))
      end.sort_by { |l| l['updated_at'] || '' }.reverse
    end

    # --- Template ---

    def prepare_body(text)
      return '' if text.nil? || text.empty?
      text = text.gsub("\r\n", "\n").gsub("\r", "\n").strip

      # Split into LaTeX environment blocks and plain text.
      # Environment blocks (\begin{...}...\end{...}) are passed through as-is.
      parts = text.split(/(\\begin\{[^}]+\}.*?\\end\{[^}]+\})/m)
      parts.map do |part|
        if part.match?(/\A\\begin\{/)
          part
        else
          part.gsub(/\n{2,}/, "\n\n").split("\n\n").map do |paragraph|
            paragraph.gsub("\n", " \\\\\\\\ ")
          end.join("\n\n")
        end
      end.join
    end

    def prepare_multiline(text)
      return '' if text.nil? || text.empty?
      text.gsub("\r\n", "\n").gsub("\r", "\n").strip.gsub("\n", " \\\\\\\\ ")
    end

    def build_tex(fields)
      tex = File.read(TEMPLATE_PATH)

      signature = fields['signature'].to_s
      signature = fields['fromname'].to_s if signature.empty?

      enclosures = fields['enclosures'].to_s.strip
      encl_line = enclosures.empty? ? '' : "\\encl{#{enclosures}}"

      # Build \includepdf lines for attachments
      attachments = fields['attachments'] || []
      attachment_lines = attachments.map { |a| "\\includepdf[pages=-]{#{a['filename']}}" }.join("\n")

      replacements = {
        '%%FROMNAME%%'    => fields['fromname'].to_s,
        '%%FROMADDRESS%%' => prepare_multiline(fields['fromaddress'].to_s),
        '%%FROMPHONE%%'   => fields['fromphone'].to_s,
        '%%FROMEMAIL%%'   => fields['fromemail'].to_s,
        '%%YOURREF%%'     => prepare_multiline(fields['yourref'].to_s),
        '%%SIGNATURE%%'   => signature,
        '%%RECIPIENT%%'   => prepare_multiline(fields['recipient'].to_s),
        '%%SUBJECT%%'     => fields['subject'].to_s,
        '%%OPENING%%'     => fields['opening'].to_s,
        '%%BODY%%'        => prepare_body(fields['body'].to_s),
        '%%CLOSING%%'     => fields['closing'].to_s,
        '%%ENCLOSURES%%'  => encl_line,
        '%%ATTACHMENTS%%' => attachment_lines,
      }

      replacements.each do |placeholder, value|
        if value.strip.empty?
          # Remove entire lines containing only this placeholder (with optional surrounding whitespace/commands)
          tex.gsub!(/^[^\n]*#{Regexp.escape(placeholder)}[^\n]*\n?/, '')
        else
          tex.gsub!(placeholder) { value }
        end
      end
      tex
    end

    def extract_errors(log)
      lines = log.lines
      errors = []
      lines.each_with_index do |line, i|
        if line.match?(/^!/) || line.match?(/^l\.\d+/) || line.match?(/LaTeX Error/) || line.match?(/Emergency stop/)
          # Include surrounding context
          from = [i - 2, 0].max
          to = [i + 3, lines.length - 1].min
          errors.concat(lines[from..to])
          errors << "---\n"
        end
      end
      return errors.join if errors.any?
      # Fallback: return last 40 lines if no specific errors found
      lines.last(40).join
    end

    def compile_pdf(fields)
      tex_content = build_tex(fields)

      Dir.mktmpdir do |dir|
        tex_path = File.join(dir, 'letter.tex')
        File.write(tex_path, tex_content)

        # Copy attachment PDFs into temp dir so pdflatex can find them
        (fields['attachments'] || []).each do |att|
          src = File.join(UPLOADS_DIR, fields['id'].to_s, att['filename'])
          FileUtils.cp(src, dir) if File.exist?(src)
        end

        2.times do
          _stdout, stderr, status = Open3.capture3(
            'pdflatex', '-interaction=nonstopmode', '-halt-on-error', 'letter.tex',
            chdir: dir
          )
          unless status.success?
            log_path = File.join(dir, 'letter.log')
            log_content = File.exist?(log_path) ? File.read(log_path) : stderr
            return { error: true, log: extract_errors(log_content) }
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
    @authors = load_authors
    erb :editor
  end

  get '/letters/:id' do
    @letter = load_letter(params[:id])
    halt 404, 'Letter not found' unless @letter
    @authors = load_authors
    erb :editor
  end

  # --- Author routes ---

  get '/authors' do
    content_type :json
    JSON.generate(load_authors)
  end

  post '/authors' do
    authors = load_authors
    author = { 'id' => SecureRandom.uuid }
    AUTHOR_FIELDS.each { |f| author[f] = params[f].to_s }
    authors << author
    save_authors(authors)
    content_type :json
    JSON.generate(author)
  end

  put '/authors/:id' do
    authors = load_authors
    author = authors.find { |a| a['id'] == params[:id] }
    halt 404, 'Author not found' unless author
    AUTHOR_FIELDS.each { |f| author[f] = params[f].to_s }
    save_authors(authors)
    content_type :json
    JSON.generate(author)
  end

  delete '/authors/:id' do
    authors = load_authors
    authors.reject! { |a| a['id'] == params[:id] }
    save_authors(authors)
    content_type :json
    JSON.generate({ deleted: true })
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

  # --- Attachment routes ---

  post '/letters/:id/attachments' do
    letter = load_letter(params[:id])
    halt 404, 'Letter not found' unless letter

    file = params[:file]
    halt 400, 'No file uploaded' unless file && file[:tempfile]
    halt 400, 'Only PDF files allowed' unless file[:filename] =~ /\.pdf\z/i

    # Sanitize filename: keep only safe chars
    safe_name = File.basename(file[:filename]).gsub(/[^a-zA-Z0-9._-]/, '_')
    upload_dir = letter_uploads_dir(params[:id])
    dest = File.join(upload_dir, safe_name)
    FileUtils.cp(file[:tempfile].path, dest)

    letter['attachments'] ||= []
    letter['attachments'] << { 'filename' => safe_name, 'original' => file[:filename] }
    File.write(File.join(data_dir, "#{params[:id]}.json"), JSON.pretty_generate(letter))

    content_type :json
    JSON.generate(letter)
  end

  delete '/letters/:id/attachments/:filename' do
    letter = load_letter(params[:id])
    halt 404, 'Letter not found' unless letter

    filename = params[:filename]
    letter['attachments'] ||= []
    letter['attachments'].reject! { |a| a['filename'] == filename }
    File.write(File.join(data_dir, "#{params[:id]}.json"), JSON.pretty_generate(letter))

    # Remove file from disk
    path = File.join(UPLOADS_DIR, params[:id], filename)
    File.delete(path) if File.exist?(path)

    content_type :json
    JSON.generate(letter)
  end

  post '/letters/:id/compile' do
    letter = load_letter(params[:id])
    halt 404, 'Letter not found' unless letter
    result = compile_pdf(letter)
    if result[:error]
      status 422
      content_type :json
      JSON.generate({ error: true, log: result[:log] })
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
      content_type :json
      JSON.generate({ error: true, log: result[:log] })
    else
      content_type 'application/pdf'
      result[:pdf]
    end
  end

  run! if app_file == $PROGRAM_NAME
end
