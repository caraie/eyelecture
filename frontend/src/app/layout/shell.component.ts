import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { AuthService } from '../core/services/auth.service';
import { ViewModeService } from '../core/services/view-mode.service';
import { ThemeService } from '../core/services/theme.service';
import { UsersService } from '../core/services/users.service';
import { EyeLogoComponent } from '../shared/components/eye-logo.component';
import { AccountBannerComponent } from './account-banner.component';
import { ROLE_LABELS, initialsOf } from '../core/models/user.model';

interface NavItem {
  label: string;
  icon: string;
  route: string;
  /** Shows the pending-review count next to the link. */
  badge?: boolean;
}

@Component({
  selector: 'el-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    MatDividerModule,
    EyeLogoComponent,
    AccountBannerComponent,
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UsersService);
  readonly theme = inject(ThemeService);
  readonly viewMode = inject(ViewModeService);

  readonly user = this.auth.user;
  /** Owned by UsersService so the validation queue can refresh it after a decision. */
  readonly pendingCount = this.users.pendingValidationCount;
  readonly navOpen = signal(false);

  /**
   * On a temporary password, so the only reachable screen is change-password.
   *
   * The navigation is hidden rather than disabled. Every link here is refused by
   * `authGuard` and the API refuses the requests behind them too, so showing them
   * offers a way in that does not exist — and the resulting nothing-happens reads as
   * a broken app rather than as a locked one. Goes back on its own the moment the
   * password is replaced, because this is derived from the session.
   */
  readonly locked = computed(
    () => this.auth.mustChangePassword() || this.auth.mustCompleteProfile(),
  );

  readonly roleLabel = computed(() => {
    // Blank until the profile is finished. The column has a default, so an account
    // that has not picked a rank still carries one — showing it would tell somebody
    // they are a medical student when nobody, including them, has said so.
    if (this.auth.mustCompleteProfile()) return '';
    const role = this.user()?.role;
    return role ? ROLE_LABELS[role] : '';
  });

  readonly initials = computed(() => {
    const user = this.user();
    return user ? initialsOf(user) : '';
  });

  readonly navGroups = computed<{ title: string; items: NavItem[] }[]>(() => {
    const groups: { title: string; items: NavItem[] }[] = [
      {
        title: 'Overview',
        items: [
          { label: 'Dashboard', icon: 'dashboard', route: '/app/dashboard' },
          // Browsing the bank is what everybody is here for, administrators
          // included, so it sits above the screens about people.
          { label: 'Lecture bank', icon: 'video_library', route: '/app/lectures' },
          // Everybody takes quizzes, so their own results sit here rather than
          // behind a role.
          { label: 'My activity', icon: 'insights', route: '/app/activity' },
        ],
      },
    ];

    if (this.auth.canReview()) {
      groups.push({
        title: 'People',
        items: [
          {
            label: 'Validation queue',
            icon: 'how_to_reg',
            route: '/app/validation',
            badge: true,
          },
        ],
      });
    }

    // Both reviewers get the People screen; the server decides how much of it they
    // see. The label is the honest difference — a program administrator's list is
    // their institution, not the platform.
    if (this.auth.canReview()) {
      groups[groups.length - 1].items.push({
        label: this.auth.isSuperUser() ? 'All users' : 'Your institution',
        icon: 'group',
        route: '/app/users',
      });
    }

    // Writing lectures is not an administrative job: an attending physician or
    // a fellow teaches without running anything. Curating the shelves is, so
    // the two live in the same group but behind different checks.
    if (this.auth.canWriteLectures()) {
      const content: NavItem[] = [
        { label: 'Your lectures', icon: 'co_present', route: '/app/lectures/mine' },
      ];
      if (this.auth.canReview()) {
        content.push({
          label: 'Sections & subsections',
          icon: 'account_tree',
          route: '/app/lecture-bank',
        });
      }
      groups.push({ title: 'Content', items: content });
    }

    if (this.auth.isSuperUser()) {
      groups.push({
        title: 'Administration',
        items: [
          { label: 'Institutions', icon: 'school', route: '/app/institutions' },
          { label: 'Reference lists', icon: 'list_alt', route: '/app/catalogs' },
          {
            label: 'Super Users',
            icon: 'admin_panel_settings',
            route: '/app/admins',
          },
        ],
      });
    }

    groups.push({
      title: 'Account',
      items: [{ label: 'Profile', icon: 'person', route: '/app/profile' }],
    });

    return groups;
  });

  constructor() {
    // Not while locked: the API refuses everything but /me, change-password and
    // logout, so this would only produce a failed request behind a hidden badge.
    if (this.auth.canReview() && !this.locked()) this.refreshPendingCount();
  }

  refreshPendingCount(): void {
    this.users.refreshPendingCount();
  }

  toggleNav(): void {
    this.navOpen.update((open) => !open);
  }

  closeNav(): void {
    this.navOpen.set(false);
  }

  logout(): void {
    this.auth.logout();
  }
}
