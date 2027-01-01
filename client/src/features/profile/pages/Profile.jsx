import { useState } from 'react';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { useToast } from '../../../context/ToastContext.jsx';
import { WindowCard } from '../../../components/common/WindowCard.jsx';
import { CalendarIcon, CheckIcon } from '../../../components/common/Icons.jsx';
import { ThemeSwitch } from '../components/ThemeSwitch.jsx';

function LineIcon({ children }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

function DetailTile({ label, value, icon, tone, action }) {
  return (
    <div className="profile-detail">
      <span className={`profile-detail__icon profile-detail__icon--${tone}`}>{icon}</span>
      <div className="profile-detail__text">
        <dt className="profile-detail__label">{label}</dt>
        <dd className="profile-detail__value">{value}</dd>
      </div>
      {action}
    </div>
  );
}

// Lets a long address wrap before the @ instead of in the middle of a word
function EmailText({ email = '' }) {
  const at = email.indexOf('@');
  if (at < 0) return email;
  return (
    <>
      {email.slice(0, at)}
      <wbr />
      {email.slice(at)}
    </>
  );
}

export function Profile() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [isEmailCopied, setIsEmailCopied] = useState(false);

  const memberSince = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })
    : 'N/A';

  const handleCopyEmail = () => {
    if (!user?.email) return;
    navigator.clipboard?.writeText(user.email);
    setIsEmailCopied(true);
    toast?.success?.('Email address copied to clipboard!');
    setTimeout(() => setIsEmailCopied(false), 2000);
  };

  const initial = user?.username ? user.username.charAt(0).toUpperCase() : 'U';

  return (
    <div className="profile-page">
      {/* Identity: the details below are not repeated here */}
      <section className="profile-hero" aria-labelledby="profile-title">
        <div className="profile-hero__banner" />
        <div className="profile-hero__body">
          <div className="profile-hero__avatar" aria-hidden="true">
            {initial}
          </div>
          <h1 id="profile-title" className="profile-hero__name">
            {user?.username}
          </h1>
        </div>
      </section>

      <WindowCard title="Profile Details" headerBg="canvas">
        <dl className="profile-details">
          <DetailTile
            label="Username"
            value={user?.username}
            tone="lime"
            icon={
              <LineIcon>
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </LineIcon>
            }
          />
          <DetailTile
            label="Email Address"
            value={<EmailText email={user?.email} />}
            tone="blue"
            icon={
              <LineIcon>
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                <polyline points="22,6 12,13 2,6" />
              </LineIcon>
            }
            action={
              <button
                type="button"
                className="icon-btn"
                onClick={handleCopyEmail}
                aria-label="Copy email address"
                title="Copy email to clipboard"
              >
                {isEmailCopied ? (
                  <CheckIcon size={16} />
                ) : (
                  <LineIcon>
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </LineIcon>
                )}
              </button>
            }
          />
          <DetailTile
            label="Account Role"
            value={user?.role || 'ADMIN'}
            tone="lime"
            icon={
              <LineIcon>
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </LineIcon>
            }
          />
          <DetailTile label="Member Since" value={memberSince} tone="muted" icon={<CalendarIcon size={20} />} />
        </dl>
      </WindowCard>

      <WindowCard title="Appearance" headerBg="canvas">
        <ThemeSwitch />
      </WindowCard>
    </div>
  );
}
