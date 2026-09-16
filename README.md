cd backend-service
.\mvnw.cmd spring-boot:run

cd movie-data-prep
pip install -r requirements.txt
python prepare_data.py
python import_movies_to_mysql.py

cd ai-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
uvicorn collaborative_service:app --host 0.0.0.0 --port 8001   

cd frontend-web
npm install
npm run dev

docker run --name movieloom-mysql -e MYSQL_ROOT_PASSWORD=01238780545 -e MYSQL_DATABASE=movieloom_db -p 3306:3306 -d mysql:8.0