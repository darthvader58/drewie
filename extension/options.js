document.querySelector('form').addEventListener('submit', async event => {
  event.preventDefault();
  const status = document.getElementById('status');
  const pairingToken = document.getElementById('token').value.trim();
  await chrome.storage.local.set({ pairingToken });
  const response = await chrome.runtime.sendMessage({ type: 'health' });
  status.textContent = response.error || 'Connected. Drewie is ready to draw with you!';
  if (!response.error) document.getElementById('token').value = '';
});
