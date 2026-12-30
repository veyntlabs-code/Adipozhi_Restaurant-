// Strip browser-extension-injected attributes before React hydration runs.
if (typeof document !== 'undefined') {
  const stripExtensionAttrs = () => {
    const tagged = document.querySelectorAll('[bis_skin_checked]');
    for (let i = 0; i < tagged.length; i += 1) {
      tagged[i].removeAttribute('bis_skin_checked');
    }

    const targets = [document.documentElement, document.body];
    for (const el of targets) {
      if (!el) continue;
      for (const attr of Array.from(el.attributes)) {
        if (
          attr.name === 'bis_skin_checked' ||
          attr.name.startsWith('__processed_')
        ) {
          el.removeAttribute(attr.name);
        }
      }
    }
  };

  stripExtensionAttrs();
}
