import type { SVGProps } from 'react';
const SvgChevronUpOutlined = (props: SVGProps<SVGSVGElement>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="1em"
    height="1em"
    fill="none"
    viewBox="0 0 16 16"
    {...props}
  >
    <defs>
      <clipPath id="chevron-up-outlined__a">
        <rect width={16} height={16} rx={0} />
      </clipPath>
    </defs>
    <g clipPath="url(#chevron-up-outlined__a)">
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M3.667 11.1q.317 0 .542-.225l4.124-4.124 4.125 4.124q.224.225.542.225t.542-.225q.225-.224.225-.542 0-.317-.225-.542L8.875 5.125Q8.651 4.9 8.333 4.9q-.317 0-.542.225L3.125 9.79q-.225.225-.225.542t.225.542.542.225"
      />
    </g>
  </svg>
);
export default SvgChevronUpOutlined;
