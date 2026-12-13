import React, { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';

export default function InstallAppBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [iosHintOpen, setIosHintOpen] = useState(false);

  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true);

  const isIos =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !window.MSStream;

  useEffect(() => {
    if (isStandalone) {
      setIsInstalled(true);
      return;
    }

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [isStandalone]);

  if (isInstalled || isStandalone) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    if (isIos) {
      setIosHintOpen((v) => !v);
    }
  };

  if (!deferredPrompt && !isIos) return null;

  return (
    <>
      <button
        type="button"
        className="bms-install-btn"
        onClick={handleInstallClick}
        title="Install CineMyShow 3D as an app on your phone or desktop"
      >
        {deferredPrompt ? <Download size={14} /> : <Smartphone size={14} />}
        <span>Install App</span>
      </button>

      {iosHintOpen && (
        <div className="ios-install-popover" role="status">
          <span>
            Tap Chrome/Safari <strong>Share</strong> icon, then select{' '}
            <strong>Add to Home Screen</strong>.
          </span>
          <button
            type="button"
            onClick={() => setIosHintOpen(false)}
            aria-label="Close install hint"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </>
  );
}
