import type { SVGProps } from 'react';
const SvgGoogle = (props: SVGProps<SVGSVGElement>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="1em"
    height="1em"
    fill="none"
    viewBox="0 0 16 16"
    {...props}
  >
    <defs>
      <clipPath id="google__a">
        <rect width={16} height={16} rx={0} />
      </clipPath>
    </defs>
    <g clipPath="url(#google__a)">
      <path
        fill="#4285F4"
        d="M15 8.213q0-.682-.113-1.356H8.152v2.688h3.857a3.32 3.32 0 0 1-1.431 2.134v1.793h2.3C14.226 12.224 15 10.389 15 8.213"
      />
      <path
        fill="#34A853"
        d="M8.152 15.204c1.932 0 3.546-.644 4.726-1.732l-2.3-1.79c-.644.429-1.46.692-2.426.692-1.866 0-3.444-1.258-4.01-2.957H1.768v1.842a7.14 7.14 0 0 0 6.383 3.945"
      />
      <path
        fill="#FBBC05"
        d="M4.141 9.417c-.151-.439-.227-.9-.226-1.365a4.3 4.3 0 0 1 .226-1.365V4.846H1.77a7.07 7.07 0 0 0 0 6.413z"
      />
      <path
        fill="#EA4335"
        d="M8.152 3.731c1.055 0 1.997.364 2.742 1.073l2.038-2.038C11.698 1.61 10.084.9 8.152.9A7.14 7.14 0 0 0 1.77 4.846l2.372 1.841c.567-1.698 2.143-2.956 4.011-2.956"
      />
    </g>
  </svg>
);
export default SvgGoogle;
