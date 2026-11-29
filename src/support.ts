const images = import.meta.glob<string>('./assets/support/*.{png,jpg,jpeg,webp}', {
  eager: true, query: '?url', import: 'default',
});
const methods = [
  { id: 'wechat', label: '微信' },
  { id: 'alipay', label: '支付宝' },
].flatMap((method) => {
  const image = Object.entries(images).find(([path]) => path.slice(path.lastIndexOf('/') + 1).split('.')[0] === method.id);
  return image ? [{ ...method, src: image[1], filename: image[0].slice(image[0].lastIndexOf('/') + 1) }] : [];
});

const dialog = document.getElementById('support') as HTMLDialogElement;
const code = new Image(280, 280);
code.id = 'support-code';
code.hidden = true;
const save = document.getElementById('support-save') as HTMLAnchorElement;
const status = document.getElementById('support-status')!;
const help = document.getElementById('support-help')!;
const choices = document.getElementById('support-methods')!;

function selectMethod(index: number) {
  const method = methods[index];
  code.hidden = save.hidden = help.hidden = true;
  status.textContent = '正在加载收款码…';
  choices.querySelectorAll('button').forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  code.onload = () => {
    code.hidden = save.hidden = help.hidden = false;
    status.textContent = '';
  };
  code.onerror = () => {
    code.hidden = save.hidden = help.hidden = true;
    status.textContent = '收款码加载失败，请关闭后重试。';
  };
  code.alt = `${method.label}收款码`;
  code.src = method.src;
  document.getElementById('support-image')!.replaceChildren(code);
  save.href = method.src;
  save.download = method.filename;
}

choices.replaceChildren(...methods.map((method, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn';
  button.textContent = method.label;
  button.onclick = () => selectMethod(index);
  return button;
}));
choices.hidden = methods.length === 0;

// 原生模态框管理焦点与 Esc；窗口内的按键不传给游戏快捷键。
dialog.addEventListener('keydown', (event) => event.stopPropagation());
dialog.addEventListener('click', (event) => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
});

export const isSupportOpen = () => dialog.open;
export function openSupport() {
  if (dialog.open) return;
  if (methods.length) selectMethod(0);
  else status.textContent = '收款码准备中，感谢你的关注。';
  dialog.showModal();
}
