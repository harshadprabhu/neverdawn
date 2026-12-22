/**
 * "Support us": pay any amount from any UPI app, by QR code or UPI ID. No button that opens the app:
 * this is a shop's UPI ID, and a payment to it started from a web link was refused by the UPI network when tried.
 */
const UPI = 'Q00908267@ybl';
/** a picture of upi://pay?pa=<UPI>&pn=Neverdawn&cu=INR; make it again if the ID changes */
const QR = 'support-qr.png';

export function mountSupport(root: HTMLElement, button: HTMLElement) {
  const box = document.createElement('dialog');
  box.className = 'support';
  box.setAttribute('aria-labelledby', 'support-title');
  box.innerHTML = `
    <h2 id="support-title">Support us</h2>
    <p>Pay any amount from any UPI app.</p>
    <img src="${QR}" width="640" height="640" alt="QR code to pay ${UPI}" loading="lazy">
    <p class="support-id">${UPI}</p>
    <div class="support-more">
      <a href="${QR}" download="neverdawn-upi-qr.png">Download QR</a>
      <button type="button" data-copy>Copy UPI ID</button>
      <button type="button" data-close>Close</button>
    </div>`;
  root.append(box);
  const copy = box.querySelector<HTMLButtonElement>('[data-copy]')!;
  let back = 0;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(UPI);
      copy.textContent = 'Copied';
    } catch {
      // no clipboard here: select the ID, ready to copy by hand
      getSelection()?.selectAllChildren(box.querySelector('.support-id')!);
      copy.textContent = 'Selected above';
    }
    window.clearTimeout(back);
    back = window.setTimeout(() => (copy.textContent = 'Copy UPI ID'), 2500);
  });
  box.querySelector('[data-close]')!.addEventListener('click', () => box.close());
  // a tap outside the card closes it
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  button.addEventListener('click', () => box.showModal());
}
