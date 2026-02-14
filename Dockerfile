FROM ruby:3.3-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    texlive-latex-recommended \
    texlive-lang-german \
    texlive-fonts-recommended \
    texlive-latex-extra \
    texlive-fonts-extra \
    build-essential \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY Gemfile Gemfile.lock* ./
RUN bundle install

COPY . .

RUN mkdir -p data

EXPOSE 4567

CMD ["ruby", "app.rb"]
