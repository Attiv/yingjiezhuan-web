// 安装包直接读取本地资源，只有网页需要 Service Worker 离线缓存。
if (import.meta.env.PROD && ['http:', 'https:'].includes(location.protocol) && location.hostname !== 'appassets.androidplatform.net' && 'serviceWorker' in navigator) {
  const register = () => {
    void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((error: unknown) => {
      console.warn('离线支持未启用：', error);
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
