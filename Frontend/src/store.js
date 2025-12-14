import { create } from 'zustand';

const useStore = create((set) => ({
  currentStep: 0, // 0: upload, 1: train, 2: predict
  uploadedFile: null,
  trainedModels: [],
  setCurrentStep: (step) => set({ currentStep: step }),
  setUploadedFile: (file) => set({ uploadedFile: file }),
  addTrainedModel: (model) => set((state) => ({ trainedModels: [...state.trainedModels, model] })),
}));

export default useStore;