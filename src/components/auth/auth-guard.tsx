import React from 'react';
import { useAuth } from '../../store/authContext';
import { UserRole, Permission } from '../../types/auth';
import { AccessDeniedScreen } from '../layout/access-denied';
import { hasPermission } from '../../utils/permissions';
import { LoadingState } from '../ui/loading-state';

interface RequireAuthProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export const RequireAuth: React.FC<RequireAuthProps> = ({ children, fallback }) => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <LoadingState label="Verifying active session..." size="lg" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <>{fallback || null}</>;
  }

  return <>{children}</>;
};

interface RequireRoleProps {
  allowedRoles: UserRole[];
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export const RequireRole: React.FC<RequireRoleProps> = ({
  allowedRoles,
  children,
  fallback,
}) => {
  const { session, isLoading } = useAuth();

  if (isLoading) return null;

  if (!session) return null;

  if (!allowedRoles.includes(session.user.role)) {
    return (
      <>
        {fallback || (
          <AccessDeniedScreen
            reason={`This section requires ${allowedRoles.join(' or ')} privileges. Your current role is ${session.user.role}.`}
          />
        )}
      </>
    );
  }

  return <>{children}</>;
};

interface RequirePermissionProps {
  permission: Permission;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export const RequirePermission: React.FC<RequirePermissionProps> = ({
  permission,
  children,
  fallback,
}) => {
  const { session, isLoading } = useAuth();

  if (isLoading) return null;
  if (!session) return null;

  if (!hasPermission(session, permission)) {
    return (
      <>
        {fallback || (
          <AccessDeniedScreen
            reason={`You lack the required permission (${permission}) to view or edit this resource.`}
          />
        )}
      </>
    );
  }

  return <>{children}</>;
};
