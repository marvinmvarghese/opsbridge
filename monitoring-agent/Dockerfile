FROM python:3.14-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/app
RUN addgroup --system opsbridge && adduser --system --ingroup opsbridge opsbridge
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY src ./src
USER opsbridge
CMD ["python", "-m", "src.agent"]
