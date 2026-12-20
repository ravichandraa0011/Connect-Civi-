# Civil Engineer Directory (Django + PostgreSQL)

Standalone Django 5 + PostgreSQL implementation of the Civil Engineer Directory specification.

## Pinned dependency versions (`requirements.txt`)
- Django==5.1.4
- psycopg[binary]==3.2.3
- argon2-cffi==23.1.0
- Pillow==11.0.0
- ImageHash==4.3.1
- python-dotenv==1.0.1
- requests==2.32.3

## Local setup
1. Create a PostgreSQL database and copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Install Python dependencies in a virtual environment:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```
3. Run migrations and seed demo data:
   ```bash
   python manage.py makemigrations directory
   python manage.py migrate
   python manage.py seed_directory
   ```
4. Create an administrator account:
   ```bash
   python manage.py createsuperuser
   ```
5. Start the development server:
   ```bash
   python manage.py runserver 0.0.0.0:8000
   ```
6. Run unit tests and nightly maintenance jobs:
   ```bash
   python manage.py test directory
   python manage.py nightly_jobs
   ```
