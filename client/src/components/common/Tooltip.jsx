import { useEffect, useState } from 'react';

const DELAY_MS = 350;
const EDGE = 8;

/**
 * Shows every `title` of the app in the app's own style. The attribute is set aside while the
 * tooltip is open, so the browser does not add its own, and put back afterwards.
 */
export function TooltipLayer() {
  const [tip, setTip] = useState(null); // { text, left, top, isBelow }

  useEffect(() => {
    let owner = null;
    let timer = null;

    const hide = () => {
      clearTimeout(timer);
      if (owner && !owner.hasAttribute('title')) owner.setAttribute('title', owner.dataset.tip);
      if (owner) delete owner.dataset.tip;
      owner = null;
      setTip(null);
    };
    const show = (target, delay) => {
      const next = target instanceof Element ? target.closest('[title], [data-tip]') : null;
      if (next === owner) return;
      hide();
      const text = next?.getAttribute('title');
      if (!text) return;
      owner = next;
      owner.dataset.tip = text;
      owner.removeAttribute('title');
      timer = setTimeout(() => {
        if (!next.isConnected) return hide();
        const box = next.getBoundingClientRect();
        const half = Math.min(120, window.innerWidth / 2 - EDGE);
        const isBelow = box.top < 56;
        return setTip({
          text,
          left: Math.min(Math.max(box.left + box.width / 2, half + EDGE), window.innerWidth - half - EDGE),
          top: isBelow ? box.bottom + EDGE : box.top - EDGE,
          isBelow
        });
      }, delay);
    };

    const handleOver = (event) => event.pointerType === 'mouse' && show(event.target, DELAY_MS);
    const handleFocus = (event) => event.target.matches?.(':focus-visible') && show(event.target, 0);
    document.addEventListener('pointerover', handleOver);
    document.addEventListener('focusin', handleFocus);
    document.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', hide);
    window.addEventListener('scroll', hide, true);
    return () => {
      hide();
      document.removeEventListener('pointerover', handleOver);
      document.removeEventListener('focusin', handleFocus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('pointerdown', hide);
      window.removeEventListener('scroll', hide, true);
    };
  }, []);

  if (!tip) return null;
  return (
    <div className={`tooltip ${tip.isBelow ? 'tooltip--below' : ''}`} role="tooltip" style={{ left: tip.left, top: tip.top }}>
      {tip.text}
    </div>
  );
}
