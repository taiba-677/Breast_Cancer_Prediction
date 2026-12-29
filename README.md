<p align="left">
  <img src="https://github.com/user-attachments/assets/9e196ed5-463f-4816-b801-77b6ec54ae14" width="85" alt="CellScope Logo" />
</p>

# CellScope: Breast Cancer Prediction System

**CellScope** is an AI-powered machine learning web application that classifies breast tumors as **Benign** or **Malignant** using 30 tumor-related input features demonstrating the practical application of AI in healthcare. Built with React, TypeScript, FastAPI, and Scikit-learn uses Logistic Regression model to provide real-time predictions, an interactive dashboard, prediction history, email sharing, and n8n + MCP workflow automation.

🔗 **Live Demo:** [CellScope – Breast Cancer Prediction](https://breast-cancer-prediction-system-phi.vercel.app/)


## ✨ Key Features

- **Tumor Classification:** Benign / Malignant classification using Logistic Regression.
- **Interactive Dashboard:** Visualizes prediction results using Recharts.
- **Prediction History:** Tracks previous prediction records.
- **Email Sharing:** Share prediction results through email.
- **FastAPI Backend:** Processes input data using Pandas and NumPy.
- **n8n + MCP Automation:** Integrates workflows with external tools using Model Context Protocol.

## 🏗️ System Architecture

<img src="https://github.com/user-attachments/assets/01a3f962-6a9d-4ea9-be0c-8a897e7add5f" width="650" alt="CellScope System Architecture" />

## 🛠️ Tech Stack

- **Frontend:** React.js, TypeScript, Vite, Tailwind CSS, Recharts
- **Backend & ML:** Python, FastAPI, Scikit-learn, Logistic Regression, Pandas, NumPy
- **Automation:** n8n, Model Context Protocol (MCP)
- **Deployment:** Vercel, Git, GitHub

## 🧪 API Testing

**Endpoint**

```http
POST https://breast-cancer-api-vert.vercel.app/predict
```

**Request Body (JSON)**

```json
{
  "features": {
    "radius_mean": 17.99,
    "texture_mean": 10.38,
    "perimeter_mean": 122.8,
    "area_mean": 1001.0,
    "smoothness_mean": 0.1184,
    "compactness_mean": 0.2776,
    "concavity_mean": 0.3001,
    "concave points_mean": 0.1471,
    "symmetry_mean": 0.2419,
    "fractal_dimension_mean": 0.07871,
    "radius_se": 1.095,
    "texture_se": 0.9053,
    "perimeter_se": 8.589,
    "area_se": 153.4,
    "smoothness_se": 0.006399,
    "compactness_se": 0.04904,
    "concavity_se": 0.05373,
    "concave points_se": 0.01587,
    "symmetry_se": 0.03003,
    "fractal_dimension_se": 0.006193,
    "radius_worst": 25.38,
    "texture_worst": 17.33,
    "perimeter_worst": 184.6,
    "area_worst": 2019.0,
    "smoothness_worst": 0.1622,
    "compactness_worst": 0.6656,
    "concavity_worst": 0.7119,
    "concave points_worst": 0.2654,
    "symmetry_worst": 0.4601,
    "fractal_dimension_worst": 0.1189
  }
}
```

**Successful Response**

```json
{
  "prediction": "Malignant",
  "malignant_probability": 1.0
}
```

**Response Fields**
- `prediction`: Predicted tumor classification.
- `malignant_probability`: Model-estimated probability of the malignant class.

**How to Test with Postman**

1. Select `POST` and enter the API endpoint.
2. Go to **Body → raw → JSON**.
3. Paste the request body.
4. Click **Send** to view the prediction.

## 🚀 Run Locally

```bash
git clone https://github.com/taiba-677/Breast_Cancer_Prediction.git
cd Breast_Cancer_Prediction
npm install
```

Create `.env` from `.env.example` and configure the required environment variables.

```bash
npm run dev
```

## Acknowledgements

Built as part of the **PSEB x atomcamp AI Bootcamp**. Special thanks to my trainer, **Imran Kazmi**, for his guidance.

## Disclaimer

This project is for educational purposes only and is not a medical diagnosis. Consult a qualified healthcare professional for medical advice.

## Developer

**Tayyaba Shakeel** | AI Engineer | Python Developer | Machine Learning Enthusiast

[GitHub](https://github.com/taiba-677) · [LinkedIn](https://linkedin.com/in/tayaba-malik)
