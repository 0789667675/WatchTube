import shared from '../web/tailwind.config';
export default { ...shared, content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}', '../web/src/**/*.{ts,tsx}'] };
