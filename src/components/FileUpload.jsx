/**
 * 文件上传组件
 * 支持拖拽上传、点击上传、Base64上传
 */
import { useState, useRef, useCallback } from 'react';

const API_BASE = 'http://localhost:8080/v1';

function FileUpload({
  type = 'image', // image | video | data | model | general
  multiple = false,
  accept,
  maxSize = 100, // MB
  onUploadComplete,
  onError,
  className = '',
  buttonText = '上传文件',
  showPreview = true,
  token
}) {
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);

  const defaultAccept = {
    image: 'image/jpeg,image/png,image/gif,image/webp',
    video: 'video/mp4,video/mpeg,video/quicktime',
    data: '.json,.csv,.parquet',
    model: '.onnx,.pt,.pth,.h5,.pb',
    general: '*/*'
  };

  const handleFiles = useCallback(async (fileList) => {
    const validFiles = [];
    const maxSizeBytes = maxSize * 1024 * 1024;

    for (const file of fileList) {
      if (file.size > maxSizeBytes) {
        onError?.(`文件 ${file.name} 超过最大限制 ${maxSize}MB`);
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) return;

    setFiles(validFiles.map(f => ({
      name: f.name,
      size: f.size,
      type: f.type,
      preview: f.type.startsWith('image/') ? URL.createObjectURL(f) : null
    })));

    setUploading(true);
    setUploadProgress(0);

    try {
      const formData = new FormData();
      validFiles.forEach((file, index) => {
        formData.append(multiple ? 'files' : 'file', file);
      });

      const endpoint = multiple 
        ? `${API_BASE}/upload/${type}/batch`
        : `${API_BASE}/upload/${type}`;

      const xhr = new XMLHttpRequest();
      
      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable) {
          const progress = Math.round((e.loaded / e.total) * 100);
          setUploadProgress(progress);
        }
      });

      xhr.addEventListener('load', () => {
        setUploading(false);
        if (xhr.status >= 200 && xhr.status < 300) {
          const response = JSON.parse(xhr.responseText);
          const uploadedFiles = multiple 
            ? response.files 
            : [response.file];
          
          onUploadComplete?.(uploadedFiles, { type, response });
        } else {
          const error = JSON.parse(xhr.responseText);
          onError?.(error.error || '上传失败');
        }
      });

      xhr.addEventListener('error', () => {
        setUploading(false);
        onError?.('网络错误，上传失败');
      });

      xhr.open('POST', endpoint);
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }
      xhr.send(formData);

    } catch (error) {
      setUploading(false);
      onError?.(error.message);
    }
  }, [type, multiple, maxSize, onUploadComplete, onError, token]);

  // Base64上传（适用于图片预览后上传）
  const uploadBase64 = useCallback(async (base64Data, filename) => {
    setUploading(true);
    try {
      const response = await fetch(`${API_BASE}/upload/base64`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          data: base64Data,
          filename,
          type: 'image/png'
        })
      });

      const result = await response.json();
      setUploading(false);

      if (result.success) {
        onUploadComplete?.([result.file], { type: 'image', response: result });
      } else {
        onError?.(result.error);
      }
    } catch (error) {
      setUploading(false);
      onError?.(error.message);
    }
  }, [token, onUploadComplete, onError]);

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFiles(e.dataTransfer.files);
    }
  };

  const handleClick = () => {
    fileInputRef.current?.click();
  };

  const handleChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFiles(e.target.files);
    }
  };

  const handlePaste = (e) => {
    if (e.clipboardData.files && e.clipboardData.files.length > 0) {
      handleFiles(e.clipboardData.files);
    }
  };

  const formatSize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div 
      className={`file-upload-container ${className}`}
      onDragEnter={handleDrag}
      onDragLeave={handleDrag}
      onDragOver={handleDrag}
      onDrop={handleDrop}
      onPaste={handlePaste}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={accept || defaultAccept[type]}
        multiple={multiple}
        onChange={handleChange}
        style={{ display: 'none' }}
      />

      <div
        className={`upload-area ${dragActive ? 'drag-active' : ''}`}
        onClick={handleClick}
        style={{
          border: `2px dashed ${dragActive ? '#3b82f6' : '#d1d5db'}`,
          borderRadius: '8px',
          padding: '24px',
          textAlign: 'center',
          cursor: 'pointer',
          transition: 'all 0.2s',
          backgroundColor: dragActive ? '#eff6ff' : '#f9fafb'
        }}
      >
        {uploading ? (
          <div>
            <div className="progress-bar" style={{
              width: '100%',
              height: '8px',
              backgroundColor: '#e5e7eb',
              borderRadius: '4px',
              overflow: 'hidden'
            }}>
              <div style={{
                width: `${uploadProgress}%`,
                height: '100%',
                backgroundColor: '#3b82f6',
                transition: 'width 0.2s'
              }} />
            </div>
            <p style={{ marginTop: '8px', color: '#6b7280' }}>
              上传中... {uploadProgress}%
            </p>
          </div>
        ) : (
          <>
            <div style={{ fontSize: '32px', marginBottom: '8px' }}>📁</div>
            <p style={{ color: '#374151', marginBottom: '4px' }}>
              {buttonText}
            </p>
            <p style={{ color: '#9ca3af', fontSize: '12px' }}>
              拖拽文件到此处，或点击选择文件
            </p>
            <p style={{ color: '#9ca3af', fontSize: '12px' }}>
              最大文件大小: {maxSize}MB
            </p>
          </>
        )}
      </div>

      {showPreview && files.length > 0 && (
        <div className="file-list" style={{ marginTop: '12px' }}>
          {files.map((file, index) => (
            <div 
              key={index}
              className="file-item"
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '8px',
                backgroundColor: '#f9fafb',
                borderRadius: '4px',
                marginBottom: '4px'
              }}
            >
              {file.preview ? (
                <img 
                  src={file.preview} 
                  alt={file.name}
                  style={{
                    width: '48px',
                    height: '48px',
                    objectFit: 'cover',
                    borderRadius: '4px',
                    marginRight: '8px'
                  }}
                />
              ) : (
                <div style={{
                  width: '48px',
                  height: '48px',
                  backgroundColor: '#e5e7eb',
                  borderRadius: '4px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: '8px'
                }}>
                  📄
                </div>
              )}
              <div style={{ flex: 1 }}>
                <p style={{ fontSize: '14px', color: '#374151' }}>{file.name}</p>
                <p style={{ fontSize: '12px', color: '#9ca3af' }}>{formatSize(file.size)}</p>
              </div>
              {!uploading && (
                <span style={{ color: '#10b981' }}>✓</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default FileUpload;