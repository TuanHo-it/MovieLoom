# MovieLoom - Microservices Ecosystem Startup Guide

### 1. Cơ sở dữ liệu (MySQL Database)
```bash
docker run --name movieloom-mysql -e MYSQL_ROOT_PASSWORD=01238780545 -e MYSQL_DATABASE=movieloom_db -p 3306:3306 -d mysql:8.0
```

### 2. Spring Cloud API Gateway (Port 8080 - Single Entry Point)
```bash
cd gateway-service
.\mvnw.cmd spring-boot:run
```

### 3. Backend Service (Port 8081 - Movies, Users, Ratings, Admin)
```bash
cd backend-service
.\mvnw.cmd spring-boot:run
```

### 4. Ticket Service (Port 8002 - Express.js Mock Cinema & VNPay)
```bash
cd ticket-service
npm install
npm start
```

### 5. AI Recommendation Services (FastAPI RecSys)
```bash
cd ai-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
# Terminal 1: AI Core Engine (FAISS + Gemini + Hybrid)
uvicorn main:app --host 0.0.0.0 --port 8000

# Terminal 2: Collaborative Filtering Service
uvicorn collaborative_service:app --host 0.0.0.0 --port 8001
```

### 6. Frontend Web (Port 5173 - React Vite)
```bash
cd frontend-web
npm install
npm run dev
```

> **Ghi chú kiến trúc:**
> - Frontend kết nối duy nhất tới API Gateway tại `http://localhost:8080`.
> - Gateway định tuyến tự động tới `backend-service (8081)`, `ticket-service (8002)` và `ai-service (8000/8001)`.
> - Kiểm tra tình trạng Gateway: `GET http://localhost:8080/api/v1/gateway/status` hoặc `http://localhost:8080/actuator/health`.