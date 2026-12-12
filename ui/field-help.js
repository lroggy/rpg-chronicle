const helpButtons = document.querySelectorAll('.field-help');
for (const button of helpButtons) {
  const showHelp = () => { delete button.dataset.dismissed; };
  button.addEventListener('pointerenter', showHelp);
  button.addEventListener('focus', showHelp);
  button.addEventListener('click', () => {
    showHelp();
    button.focus({ preventScroll: true });
  });
}
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  for (const button of helpButtons) {
    if (button.matches(':hover,:focus') || button.nextElementSibling.matches(':hover')) button.dataset.dismissed = '';
  }
});
