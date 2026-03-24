import { Link, Outlet, useLocation } from 'react-router-dom';
import { Camera, LayoutDashboard, BarChart3 } from 'lucide-react';
import { cn } from '../lib/utils';

export default function Layout() {
  const location = useLocation();

  const navigation = [
    { name: 'Scanner', href: '/scanner', icon: Camera },
    { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { name: 'Analytics', href: '/analytics', icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-blue-900 text-white shadow-md border-b border-blue-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex">
              <div className="flex-shrink-0 flex items-center gap-2">
                <div className="w-8 h-8 bg-white/10 rounded-lg flex items-center justify-center">
                  <Camera className="w-5 h-5 text-blue-100" />
                </div>
                <span className="text-xl font-bold tracking-tight text-white">AttendTrack</span>
                <span className="ml-2 text-xs font-medium bg-blue-800 text-blue-200 px-2 py-1 rounded-full border border-blue-700">
                  University Edition
                </span>
              </div>
              <nav className="ml-8 flex space-x-2 items-center">
                {navigation.map((item) => {
                  const isActive = location.pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.name}
                      to={item.href}
                      className={cn(
                        'flex items-center px-3 py-2 rounded-md text-sm font-medium transition-all duration-200',
                        isActive
                          ? 'bg-blue-800 text-white shadow-sm ring-1 ring-blue-700'
                          : 'text-blue-100 hover:bg-blue-800/50 hover:text-white'
                      )}
                    >
                      <item.icon className="w-4 h-4 mr-2" />
                      {item.name}
                    </Link>
                  );
                })}
              </nav>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Outlet />
      </main>
    </div>
  );
}
