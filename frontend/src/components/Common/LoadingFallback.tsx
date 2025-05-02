import React from 'react';
import './LoadingFallback.css';

const LoadingFallback: React.FC = () => {
  return (
    <div className="loading-container">
      <div className="loading-spinner" />
      <div className="loading-text">Loading...</div>
    </div>
  );
};

export default LoadingFallback; 