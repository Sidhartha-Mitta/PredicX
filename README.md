# PredicX - Machine Learning Predictor

PredicX is a full-stack web application that allows users to upload datasets, train machine learning models, and make predictions. It supports multiple algorithms including Linear Regression, Logistic Regression, and Random Forest.

## Features

- **Data Upload**: Upload CSV files for training and prediction
- **Model Training**: Train multiple ML models with automatic evaluation
- **Prediction**: Make predictions using trained models
- **Visualization**: View model performance metrics and results
- **Responsive UI**: Modern, step-based interface built with React and TailwindCSS

## Tech Stack

### Backend
- **FastAPI**: High-performance web framework for building APIs
- **Uvicorn**: ASGI server for running FastAPI
- **Pandas & NumPy**: Data manipulation and numerical operations
- **Scikit-learn**: Machine learning algorithms and preprocessing
- **Joblib**: Model serialization
- **Matplotlib & Seaborn**: Data visualization

### Frontend
- **React**: UI library with hooks
- **Vite**: Fast build tool and development server
- **TailwindCSS**: Utility-first CSS framework
- **Zustand**: Lightweight state management

## Installation

### Prerequisites
- Python 3.8+
- Node.js 16+
- npm or yarn

### Backend Setup

1. Navigate to the Backend directory:
   ```bash
   cd Backend
   ```

2. Create a virtual environment:
   ```bash
   python -m venv venv
   source venv/bin/activate  # On Windows: venv\Scripts\activate
   ```

3. Install dependencies:
   ```bash
   pip install -r requirement.txt
   ```

4. Run the backend server:
   ```bash
   uvicorn app.main:app --reload
   ```

The API will be available at `http://localhost:8000`

### Frontend Setup

1. Navigate to the Frontend directory:
   ```bash
   cd Frontend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the development server:
   ```bash
   npm run dev
   ```

The frontend will be available at `http://localhost:5173`

## Usage

1. **Upload Data**: Start by uploading a CSV file containing your dataset
2. **Train Models**: Select and train machine learning models on your data
3. **Make Predictions**: Use trained models to make predictions on new data

## API Endpoints

- `GET /`: Welcome message
- `POST /upload/`: Upload CSV file
- `POST /train/`: Train models on uploaded data
- `POST /predict/`: Make predictions using trained models

## Project Structure

```
PredicX/
├── Backend/
│   ├── app/
│   │   ├── main.py              # FastAPI application
│   │   ├── api/
│   │   │   ├── upload.py        # File upload endpoint
│   │   │   ├── train.py         # Model training endpoint
│   │   │   └── predict.py       # Prediction endpoint
│   │   └── core/
│   │       ├── preprocessing.py # Data preprocessing utilities
│   │       ├── model_factory.py # Model creation and training
│   │       └── evaluator.py     # Model evaluation metrics
│   ├── storage/
│   │   ├── data/                # Uploaded datasets
│   │   └── models/              # Trained model files
│   ├── requirement.txt          # Python dependencies
│   └── doc.txt                  # Technology documentation
└── Frontend/
    ├── src/
    │   ├── App.jsx              # Main React component
    │   ├── store.js             # Zustand state management
    │   ├── components/
    │   │   ├── Upload.jsx       # Upload component
    │   │   ├── Train.jsx        # Training component
    │   │   └── Predict.jsx      # Prediction component
    │   └── index.css            # Global styles
    ├── package.json             # Node dependencies
    └── vite.config.js           # Vite configuration
```

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

This project is licensed under the MIT License.