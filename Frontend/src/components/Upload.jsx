import { useState } from 'react';
import useStore from '../store';

const Upload = () => {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const setUploadedFile = useStore((state) => state.setUploadedFile);
  const setCurrentStep = useStore((state) => state.setCurrentStep);

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch('/api/upload/', {
        method: 'POST',
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || 'Upload failed');
      }
      setUploadedFile(data);
      setCurrentStep(1); // Advance to train step
    } catch (error) {
      console.error('Upload failed:', error);
      alert('Upload failed: ' + error.message);
    }
    setUploading(false);
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 bg-gradient-to-br from-black to-gray-900 text-gold rounded-lg shadow-lg animate-fade-in border border-gold/20 hover:border-gold/50 transition-all duration-300 hover:shadow-2xl">
      <h2 className="text-xl sm:text-2xl md:text-3xl font-bold mb-4 sm:mb-6 bg-gradient-to-r from-gold to-yellow-300 bg-clip-text text-transparent">Upload CSV Data</h2>
      <p className="text-white text-sm sm:text-base mb-6">Select a CSV file to start your machine learning journey.</p>
      <div className="mb-6">
        <input
          type="file"
          accept=".csv"
          onChange={(e) => setFile(e.target.files[0])}
          className="mb-4 p-3 bg-gray-800 text-white rounded-lg border border-gray-600 focus:border-gold focus:outline-none transition-all duration-300 hover:bg-gray-700 w-full"
        />
      </div>
      <button
        onClick={handleUpload}
        disabled={!file || uploading}
        className="w-full px-6 py-3 bg-gradient-to-r from-gold to-yellow-500 text-black rounded-lg hover:from-yellow-500 hover:to-gold transition-all duration-300 disabled:opacity-50 animate-glow font-semibold text-lg"
      >
        {uploading ? (
          <div className="flex items-center justify-center">
            <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-black mr-2"></div>
            Uploading...
          </div>
        ) : (
          'Upload & Continue'
        )}
      </button>
    </div>
  );
};

export default Upload;