import Upload from './components/Upload';
import Train from './components/Train';
import Predict from './components/Predict';
import useStore from './store';

function App() {
  const currentStep = useStore((state) => state.currentStep);
  const uploadedFile = useStore((state) => state.uploadedFile);
  const trainedModels = useStore((state) => state.trainedModels);

  const renderStep = () => {
    switch (currentStep) {
      case 0:
        return <Upload />;
      case 1:
        return <Train />;
      case 2:
        return <Predict />;
      default:
        return <Upload />;
    }
  };

  return (
    <div className="min-h-screen w-screen bg-gradient-to-br from-black via-gray-900 to-black text-white relative flex flex-col overflow-x-hidden">
      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-gold/5 to-transparent"></div>
      <div className="flex-1 flex flex-col justify-center items-center relative z-10 w-full">
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-center mb-8 bg-gradient-to-r from-gold via-yellow-300 to-gold bg-clip-text text-transparent">
          PredicX - Machine Learning Predictor
        </h1>
        {/* Step Indicator */}
        <div className="flex justify-center mb-8 w-full max-w-md">
          <div className="flex items-center space-x-4">
            <div className="flex flex-col items-center">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all duration-500 ${currentStep >= 0 ? 'bg-gold text-black' : 'bg-gray-700 text-white'}`}>
                1
              </div>
              <span className="text-xs mt-1 text-white">Upload</span>
            </div>
            <div className={`w-16 h-1 transition-all duration-500 ${currentStep >= 1 ? 'bg-gold' : 'bg-gray-700'}`}></div>
            <div className="flex flex-col items-center">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all duration-500 ${currentStep >= 1 ? 'bg-gold text-black' : 'bg-gray-700 text-white'}`}>
                2
              </div>
              <span className="text-xs mt-1 text-white">Train</span>
            </div>
            <div className={`w-16 h-1 transition-all duration-500 ${currentStep >= 2 ? 'bg-gold' : 'bg-gray-700'}`}></div>
            <div className="flex flex-col items-center">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all duration-500 ${currentStep >= 2 ? 'bg-gold text-black' : 'bg-gray-700 text-white'}`}>
                3
              </div>
              <span className="text-xs mt-1 text-white">Predict</span>
            </div>
          </div>
        </div>
        <div className="flex justify-center w-full px-4">
          <div className="w-full max-w-4xl transition-all duration-700 ease-in-out transform animate-slide-in">
            {renderStep()}
          </div>
        </div>
        {/* Display info if available */}
        {uploadedFile && currentStep > 0 && (
          <div className="mt-8 p-4 sm:p-6 bg-gradient-to-br from-gray-800 to-gray-900 rounded-lg border border-gold/20 animate-fade-in w-full max-w-4xl">
            <h2 className="text-lg sm:text-2xl font-bold mb-4 bg-gradient-to-r from-gold to-yellow-300 bg-clip-text text-transparent">Uploaded File Info</h2>
            <p className="text-white text-sm sm:text-base">Rows: {uploadedFile.rows}</p>
            <p className="text-white text-sm sm:text-base">Columns: {uploadedFile.columns.join(', ')}</p>
          </div>
        )}
        {trainedModels.length > 0 && currentStep > 1 && (
          <div className="mt-8 p-4 sm:p-6 bg-gradient-to-br from-gray-800 to-gray-900 rounded-lg border border-gold/20 animate-fade-in w-full max-w-4xl">
            <h2 className="text-lg sm:text-2xl font-bold mb-4 bg-gradient-to-r from-gold to-yellow-300 bg-clip-text text-transparent">Trained Models</h2>
            {trainedModels.map((model, idx) => (
              <div key={idx} className="mb-4 p-4 bg-gradient-to-r from-blue-900/50 to-purple-900/50 rounded border border-blue-500/20">
                  <p className="text-white text-sm sm:text-base">Model: {model.model_name}</p>
                  <div className="text-white text-sm sm:text-base">
                    <p className="font-semibold">Metrics:</p>
                    <ul className="list-disc list-inside">
                      {Object.entries(model.metrics).map(([key, value]) => (
                        <li key={key}>{key}: {typeof value === 'number' ? value.toFixed(4) : value}</li>
                      ))}
                    </ul>
                  </div>
                </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
