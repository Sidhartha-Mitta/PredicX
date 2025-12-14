import { useState } from 'react';
import useStore from '../store';

const Train = () => {
  const uploadedFile = useStore((state) => state.uploadedFile);
  const addTrainedModel = useStore((state) => state.addTrainedModel);
  const setCurrentStep = useStore((state) => state.setCurrentStep);
  const [target, setTarget] = useState('');
  const [model, setModel] = useState('linear');
  const [type, setType] = useState('regression');
  const [training, setTraining] = useState(false);

  const handleTrain = async () => {
    if (!uploadedFile || !target) return;
    setTraining(true);
    try {
      const response = await fetch('/api/train/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          csv_path: uploadedFile.csv_path,
          target,
          model,
          type,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || 'Training failed');
      }
      addTrainedModel({ ...data, model_name: model, target });
      setCurrentStep(2); // Advance to predict step
    } catch (error) {
      console.error('Training failed:', error);
      alert('Training failed: ' + error.message);
    }
    setTraining(false);
  };

  if (!uploadedFile) return <div className="p-6 bg-black text-gold rounded-lg">Please upload a CSV first.</div>;

  return (
    <div className="p-3 sm:p-6 md:p-8 bg-gradient-to-br from-black to-gray-900 text-gold rounded-lg shadow-lg animate-fade-in border border-gold/20 hover:border-gold/50 transition-all duration-300 hover:shadow-2xl">
      <h2 className="text-xl sm:text-2xl md:text-3xl font-bold mb-4 sm:mb-6 bg-gradient-to-r from-gold to-yellow-300 bg-clip-text text-transparent">Train Your Model</h2>
      <p className="text-white text-sm sm:text-base mb-6">Configure and train a machine learning model on your data.</p>
      <div className="space-y-4 sm:space-y-6">
        <div>
          <label className="block mb-2 text-white font-semibold">Target Column:</label>
          <select
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="p-3 bg-gray-800 text-white rounded-lg w-full border border-gray-600 focus:border-gold focus:outline-none transition-all duration-300 hover:bg-gray-700"
          >
            <option value="">Select Target</option>
            {uploadedFile.columns.map((col) => (
              <option key={col} value={col}>{col}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block mb-2 text-white font-semibold">Model Type:</label>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="p-3 bg-gray-800 text-white rounded-lg w-full border border-gray-600 focus:border-gold focus:outline-none transition-all duration-300 hover:bg-gray-700"
          >
            <option value="linear">Linear Regression</option>
            <option value="logistic">Logistic Regression</option>
            <option value="rf">Random Forest</option>
          </select>
        </div>
        <div>
          <label className="block mb-2 text-white font-semibold">Problem Type:</label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="p-3 bg-gray-800 text-white rounded-lg w-full border border-gray-600 focus:border-gold focus:outline-none transition-all duration-300 hover:bg-gray-700"
          >
            <option value="regression">Regression</option>
            <option value="classification">Classification</option>
          </select>
        </div>
      </div>
      <div className="flex space-x-4 mt-6">
        <button
          onClick={() => setCurrentStep(0)}
          className="flex-1 px-6 py-3 bg-gray-700 text-white rounded-lg hover:bg-gray-600 transition-all duration-300 font-semibold text-lg"
        >
          Back to Upload
        </button>
        <button
          onClick={handleTrain}
          disabled={!target || training}
          className="flex-1 px-6 py-3 bg-gradient-to-r from-gold to-yellow-500 text-black rounded-lg hover:from-yellow-500 hover:to-gold transition-all duration-300 disabled:opacity-50 animate-glow font-semibold text-lg"
        >
          {training ? (
            <div className="flex items-center justify-center">
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-black mr-2"></div>
              Training Model...
            </div>
          ) : (
            'Train & Proceed'
          )}
        </button>
      </div>
    </div>
  );
};

export default Train;