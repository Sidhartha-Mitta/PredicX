import { useState } from 'react';
import useStore from '../store';

const Predict = () => {
  const uploadedFile = useStore((state) => state.uploadedFile);
  const trainedModels = useStore((state) => state.trainedModels);
  const setCurrentStep = useStore((state) => state.setCurrentStep);
  const [selectedModel, setSelectedModel] = useState('');
  const [inputs, setInputs] = useState({});
  const [prediction, setPrediction] = useState(null);
  const [predicting, setPredicting] = useState(false);

  const handleInputChange = (col, value) => {
    setInputs({ ...inputs, [col]: value });
  };

  const handlePredict = async () => {
    if (!selectedModel || !uploadedFile) return;
    setPredicting(true);
    try {
      const response = await fetch('/api/predict/?model_name=' + encodeURIComponent(selectedModel), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inputs),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || 'Prediction failed');
      }
      setPrediction(data.prediction);
    } catch (error) {
      console.error('Prediction failed:', error);
      alert('Prediction failed: ' + error.message);
    }
    setPredicting(false);
  };

  if (!uploadedFile || trainedModels.length === 0) return <div className="p-6 bg-black text-gold rounded-lg">Please upload a CSV and train a model first.</div>;

  const selectedModelData = trainedModels.find(m => m.model_name === selectedModel);
  const featureColumns = uploadedFile ? uploadedFile.columns.filter(col => col !== selectedModelData?.target) : [];

  return (
    <div className="p-4 sm:p-6 md:p-8 bg-gradient-to-br from-black to-gray-900 text-gold rounded-lg shadow-lg animate-fade-in border border-gold/20 hover:border-gold/50 transition-all duration-300 hover:shadow-2xl">
      <h2 className="text-xl sm:text-2xl md:text-3xl font-bold mb-4 sm:mb-6 bg-gradient-to-r from-gold to-yellow-300 bg-clip-text text-transparent">Make Predictions</h2>
      <p className="text-white text-sm sm:text-base mb-6">Use your trained model to predict outcomes based on new data.</p>
      <div className="mb-6">
        <label className="block mb-2 text-white font-semibold">Select Trained Model:</label>
        <select
          value={selectedModel}
          onChange={(e) => setSelectedModel(e.target.value)}
          className="p-3 bg-gray-800 text-white rounded-lg w-full border border-gray-600 focus:border-gold focus:outline-none transition-all duration-300 hover:bg-gray-700"
        >
          <option value="">Select Model</option>
          {trainedModels.map((model, idx) => (
            <option key={idx} value={model.model_name}>{model.model_name}</option>
          ))}
        </select>
      </div>
      {selectedModel && (
        <div className="mb-6">
          <h3 className="text-lg sm:text-xl mb-4 text-white font-semibold">Input Feature Values:</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {featureColumns.map((col) => (
              <div key={col}>
                <label className="block mb-2 text-white text-sm sm:text-base">{col}:</label>
                <input
                  type="text"
                  value={inputs[col] || ''}
                  onChange={(e) => handleInputChange(col, e.target.value)}
                  className="p-3 bg-gray-800 text-white rounded-lg w-full border border-gray-600 focus:border-gold focus:outline-none transition-all duration-300 hover:bg-gray-700"
                  placeholder={`Enter ${col}`}
                />
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="flex space-x-4">
        <button
          onClick={() => setCurrentStep(1)}
          className="flex-1 px-6 py-3 bg-gray-700 text-white rounded-lg hover:bg-gray-600 transition-all duration-300 font-semibold text-lg"
        >
          Back to Train
        </button>
        <button
          onClick={handlePredict}
          disabled={!selectedModel || predicting}
          className="flex-1 px-6 py-3 bg-gradient-to-r from-gold to-yellow-500 text-black rounded-lg hover:from-yellow-500 hover:to-gold transition-all duration-300 disabled:opacity-50 animate-glow font-semibold text-lg"
        >
          {predicting ? (
            <div className="flex items-center justify-center">
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-black mr-2"></div>
              Predicting...
            </div>
          ) : (
            'Get Prediction'
          )}
        </button>
      </div>
      {prediction !== null && (
        <div className="mt-6 p-4 sm:p-6 bg-gradient-to-r from-green-600 to-green-800 text-white rounded-lg animate-fade-in border border-green-400">
          <h3 className="text-lg sm:text-xl font-bold mb-2">Prediction Result</h3>
          <p className="text-xl sm:text-2xl font-semibold">{prediction}</p>
        </div>
      )}
    </div>
  );
};

export default Predict;