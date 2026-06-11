import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 120000,
});

// Request interceptor to automatically add Authorization: Bearer token header
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('predicx_jwt');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Auth endpoints
export const registerUser = async (email, password) => {
  const { data } = await api.post('/auth/register', { email, password });
  return data; // returns { access_token, token_type }
};

export const loginUser = async (email, password) => {
  const { data } = await api.post('/auth/login', { email, password });
  return data; // returns { access_token, token_type }
};

export const getMe = async () => {
  const { data } = await api.get('/auth/me');
  return data;
};

// Dashboard endpoints
export const getDashboardStats = async () => {
  const { data } = await api.get('/dashboard');
  return data;
};

// Datasets endpoints
export const uploadDataset = async (file) => {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await api.post('/datasets/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
};

export const githubDataset = async (url) => {
  const { data } = await api.post('/datasets/github', { url });
  return data;
};

export const listDatasets = async () => {
  const { data } = await api.get('/datasets');
  return data;
};

export const getDataset = async (id) => {
  const { data } = await api.get(`/datasets/${id}`);
  return data;
};

export const deleteDataset = async (id) => {
  const { data } = await api.delete(`/datasets/${id}`);
  return data;
};export const recommendPipeline = async ({ dataset_id, target_column }) => {
  const { data } = await api.post('/preprocess/recommend', { dataset_id, target_column });
  return data;
};

export const applyPipeline = async ({ dataset_id, target_column, pipeline_config }) => {
  const { data } = await api.post('/preprocess/apply', { dataset_id, target_column, pipeline_config });
  return data;
};


export const detectProblemType = async ({ csv_path, target_column }) => {
  const { data } = await api.post('/train/detect-problem', { csv_path, target_column });
  return data;
};

export const trainModels = async ({ dataset_id, pipeline_id, experiment_name, target_column, problem_type, models_to_train }) => {
  const { data } = await api.post('/train', { dataset_id, pipeline_id, experiment_name, target_column, problem_type, models_to_train });
  return data;
};

export const listExperiments = async () => {
  const { data } = await api.get('/experiments');
  return data;
};

export const listRuns = async (experimentId) => {
  const { data } = await api.get(`/experiments/${experimentId}/runs`);
  return data;
};

export const retrainModel = async (runId, { new_dataset_id, updated_params }) => {
  const { data } = await api.post(`/experiments/${runId}/retrain`, { new_dataset_id, updated_params });
  return data;
};

export const predictWithModel = async (modelId, input_data) => {
  const { data } = await api.post(`/predict/${modelId}`, { input_data });
  return data;
};

export const listModels = async () => {
  const { data } = await api.get('/predict/models');
  return data;
};

export const bulkPredictWithModel = async (modelId, file) => {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await api.post(`/predict/${modelId}/bulk`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
};

export const healthCheck = async () => {
  const { data } = await api.get('/health');
  return data;
};

export default api;
