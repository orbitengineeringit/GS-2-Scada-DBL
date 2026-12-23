// Start the photo alongside the entry bundle, without downloading it on a
// direct visit to a plant. External script so the strict script CSP still holds.
if (location.pathname === '/' || /^\/login\/?$/.test(location.pathname)) {
  const photo = document.createElement('link');
  photo.rel = 'preload';
  photo.as = 'image';
  photo.fetchPriority = 'high';
  photo.href = '/assets/login_bg_sunset.jpg';
  document.head.append(photo);
}

// A slow or blocked external stylesheet must never gate login or live views.
const fonts = document.createElement('link');
fonts.rel = 'stylesheet';
fonts.media = 'print';
fonts.fetchPriority = 'low';
fonts.href =
  'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap';
fonts.onload = () => {
  fonts.media = 'all';
};
document.head.append(fonts);
