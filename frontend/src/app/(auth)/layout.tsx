export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mint-surface min-h-screen w-full bg-[#FAF6F0] text-[#23140B]">
      {children}
    </div>
  );
}
