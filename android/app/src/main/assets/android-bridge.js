(() => {
  window.__yjzAndroidApp = true;
  if (window.__yjzAndroidFiles || !window.AndroidFiles) return;
  window.__yjzAndroidFiles = true;
  const save = async (anchor) => {
    try {
      const response = await fetch(anchor.href);
      if (!response.ok) throw new Error('无法读取文件');
      const blob = await response.blob();
      if (blob.size > 10 * 1024 * 1024) throw new Error('文件不能超过 10 MB');
      const reader = new FileReader();
      reader.onload = () => window.AndroidFiles.postMessage(JSON.stringify({
        name: anchor.download, mime: blob.type || 'application/octet-stream',
        data: String(reader.result).split(',')[1],
      }));
      reader.onerror = () => alert('读取文件失败，请重试。');
      reader.readAsDataURL(blob);
    } catch (error) { alert(`保存失败：${error.message}`); }
  };
  // 导出存档使用尚未插入文档的临时链接，也要交给系统文件选择器。
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) void save(this);
    else click.call(this);
  };
  document.addEventListener('click', (event) => {
    const anchor = event.target.closest?.('a[download]');
    if (!anchor?.download) return;
    event.preventDefault();
    void save(anchor);
  }, true);
})();
