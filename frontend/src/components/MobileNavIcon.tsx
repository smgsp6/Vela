const shapes = {
  dashboard:
    'M5 3h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm10 0h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM5 13h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2Zm10 0h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2Z',
  inbounds:
    'M11 3a1 1 0 0 1 2 0v6.6l2.3-2.3a1 1 0 0 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 1.4-1.4L11 9.6V3ZM4 11h2.5l2.1 3a2 2 0 0 0 1.6.8h3.6a2 2 0 0 0 1.6-.8l2.1-3H20a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Zm4 7.6a.7.7 0 0 0 .7.7h6.6a.7.7 0 0 0 0-1.4H8.7a.7.7 0 0 0-.7.7Z',
  clients:
    'M8 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7ZM2 20v-1a6 6 0 0 1 12 0v1Zm13-15a3 3 0 1 1 0 6Zm0 8a6 6 0 0 1 7 6v1h-6v-1a8 8 0 0 0-1-6Z',
  more: 'M3 4.6h18v1H3Zm0 6.9h18v1H3Zm0 6.9h18v1H3Z',
};

export default function MobileNavIcon({ name }: { name: keyof typeof shapes }) {
  return (
    <svg
      className="vela-nav-icon"
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d={shapes[name]} fillRule="evenodd" />
      {name === 'more' && (
        <>
          <circle cx="9" cy="5.1" r="2.05" />
          <circle cx="15.2" cy="12" r="2.05" />
          <circle cx="10.4" cy="18.9" r="2.05" />
        </>
      )}
    </svg>
  );
}
