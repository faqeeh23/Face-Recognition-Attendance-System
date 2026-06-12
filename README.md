# 🎓 AI Face Recognition Attendance System

[![React](https://img.shields.io/badge/Frontend-React-blue?logo=react)](https://reactjs.org/)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688?logo=fastapi)](https://fastapi.tiangolo.com/)
[![Firebase](https://img.shields.io/badge/Database-Firebase-FFCA28?logo=firebase)](https://firebase.google.com/)
[![TensorFlow](https://img.shields.io/badge/AI-TensorFlow-FF6F00?logo=tensorflow)](https://www.tensorflow.org/)
[![Python](https://img.shields.io/badge/Language-Python-3776AB?logo=python)](https://www.python.org/)

A full-stack intelligent web application built to automate the student attendance process using Deep Learning and Computer Vision. This system eliminates manual tracking, prevents attendance fraud, and provides insightful dashboards for teachers and administrators.

## ✨ Features

- **🤖 AI-Powered Facial Recognition**: Highly accurate and robust real-time face detection and verification to register student attendance automatically.
- **🛡️ Role-Based Access Control (RBAC)**: Secure multi-tier architecture with dedicated portals for **Admins**, **Teachers**, and **Observers**.
- **👨‍🏫 Advanced Teacher Dashboard**: Manage exam sessions, track real-time attendance, and monitor class sections seamlessly.
- **📊 Real-time Synchronization**: Powered by Firebase Firestore, ensuring that attendance updates instantly across all connected clients.
- **📸 Intelligent Face Enrollment**: An intuitive guided enrollment widget that helps students upload clear, high-quality reference images.

## 🛠️ Technology Stack

**Frontend:**
- React.js (Hooks, Context API)
- Firebase Authentication
- Pure CSS / Responsive Design

**Backend (AI & API):**
- Python 3.11+
- FastAPI (High-performance ASGI framework)
- TensorFlow / Keras (Deep Learning models)
- OpenCV (Computer Vision)

**Infrastructure & Database:**
- Firebase Firestore (NoSQL Database)
- Firebase Cloud Functions (Serverless logic)
- Firebase Storage (Secure image hosting)

## ⚙️ Local Setup & Installation

### 1. Prerequisites
- Node.js & npm installed
- Python 3.11+ installed
- A Firebase Project (with Firestore, Storage, and Auth enabled)

### 2. Frontend Setup
```bash
cd frontend/my-react-app
npm install

# Create a .env file and add your Firebase configurations:
# REACT_APP_FIREBASE_API_KEY=your_key
# REACT_APP_FIREBASE_PROJECT_ID=your_project_id
# ... (See Firebase documentation for details)

npm start
```

### 3. Backend Setup
```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate

pip install -r requirements.txt

# Start the FastAPI server
uvicorn main:app --reload --port 8000
```

## 🔒 Security & Privacy Notice
> **Note to Recruiters:** For privacy and security reasons, all sensitive configuration files (like `.env`), administrative secrets, and test facial images have been strictly excluded from this public repository. 

## 🤝 Contribution & License
This project was developed as a University Graduation Project. It is now open-sourced for portfolio purposes. 

---
*Designed & Developed to revolutionize classroom management.*
