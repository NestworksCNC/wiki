import type { SVGProps } from 'react';
const SvgChevronDownOutlined = (props: SVGProps<SVGSVGElement>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="1em"
    height="1em"
    fill="none"
    viewBox="0 0 16 16"
    {...props}
  >
    <defs>
      <clipPath id="chevron-down-outlined__a">
        <rect width={16} height={16} rx={0} />
      </clipPath>
    </defs>
    <g clipPath="url(#chevron-down-outlined__a)">
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M13 4.9q-.318 0-.542.224L8.333 9.25 4.21 5.124Q3.984 4.9 3.667 4.9t-.542.224-.225.542.225.543l4.666 4.666q.225.225.542.225t.542-.225l4.667-4.666q.225-.225.225-.543 0-.317-.225-.542Q13.318 4.9 13 4.9"
      />
    </g>
  </svg>
);
export default SvgChevronDownOutlined;
