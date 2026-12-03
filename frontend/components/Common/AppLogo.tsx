interface AppLogoProps {
  className?: string;
}

export function AppLogo({ className = 'size-10' }: AppLogoProps) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}logo.svg?v=wldt`}
      alt=""
      width={128}
      height={128}
      className={`shrink-0 rounded-lg object-contain ${className}`}
    />
  );
}

export default AppLogo;
