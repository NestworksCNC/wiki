import type { SVGProps } from 'react';
const SvgChevronRightOutlined = (props: SVGProps<SVGSVGElement>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="1em"
    height="1em"
    fill="none"
    viewBox="0 0 16 16"
    {...props}
  >
    <defs>
      <clipPath id="chevron-right-outlined__a">
        <rect width={16} height={16} rx={0} />
      </clipPath>
    </defs>
    <g clipPath="url(#chevron-right-outlined__a)">
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M5.233 3.333q0 .318.225.542L9.582 8l-4.124 4.125q-.225.224-.225.542 0 .317.225.542.224.224.542.224t.542-.224l4.667-4.667q.224-.224.224-.542t-.224-.542L6.542 2.79Q6.318 2.567 6 2.567t-.542.224q-.225.225-.225.542"
      />
    </g>
  </svg>
);
export default SvgChevronRightOutlined;
