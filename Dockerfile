FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY manage.py .
COPY servidor servidor
COPY web web
COPY ayuda ayuda
RUN useradd --no-create-home --uid 1000 bodega
USER bodega
EXPOSE 8000
# No fim, para uma versão nova não refazer o que vem antes.
ARG HASH= FECHA=
ENV VERSION_HASH=$HASH VERSION_FECHA=$FECHA
CMD ["sh", "-c", "python manage.py migrate --noinput && exec gunicorn servidor.wsgi -b 0.0.0.0:8000 -w 2 --threads 4 --timeout 60 --worker-tmp-dir /dev/shm --no-control-socket"]
