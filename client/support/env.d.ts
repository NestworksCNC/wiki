declare module '*.less' {
  const classes: Record<string, string>;
  export default classes;
}
declare module '*.png' {
  const url: string;
  export default url;
}
declare module '*.svg' {
  const url: string;
  export default url;
}
declare module '*.css';

interface Window {
  wikiSupport?: { beforeLanguageChange: (language: string) => Promise<boolean> };
  turnstile?: {
    render: (element: HTMLElement, options: {
      sitekey: string;
      theme: string;
      size: string;
      language: string;
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    }) => string;
    remove: (id: string) => void;
  };
}
