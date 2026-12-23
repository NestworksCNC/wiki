import type { SVGProps } from 'react';
const SvgClose = (props: SVGProps<SVGSVGElement>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="1em"
    height="1em"
    className="close__icon"
    viewBox="0 0 1024 1024"
    {...props}
  >
    <path
      fill="currentColor"
      d="M286.144 225.856a42.688 42.688 0 0 0-60.288 60.288l225.792 225.92-225.792 225.792a42.688 42.688 0 0 0 60.288 60.288L512 572.352l225.856 225.792a42.688 42.688 0 0 0 60.288-60.288L572.352 512l225.792-225.856a42.688 42.688 0 0 0-60.288-60.288L512 451.648 286.144 225.92z"
    />
  </svg>
);
export default SvgClose;
