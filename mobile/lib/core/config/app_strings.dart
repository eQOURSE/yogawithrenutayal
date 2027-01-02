/// Centralized UI strings for the student app (`AGENTS.md` §6).
abstract final class AppStrings {
  // M2 student account settings and recovery.
  static const accountEditProfile = 'Edit profile';
  static const accountChangePhone = 'Change phone number';
  static const accountNewPhone = 'New mobile number';
  static const accountSendCode = 'Send code';
  static const accountVerifyPhone = 'Verify and change number';
  static const accountSaveProfile = 'Save changes';
  static const accountUnavailable =
      'Could not complete the request. Try again.';
  static const accountInvalidField = 'Check this value and try again.';
  static const accountPhoneInUse = 'That number is already in use.';
  static const accountPhoneUnchanged = 'Enter a different mobile number.';
  static const accountPhoneSync =
      'Your verified number still needs to be saved.';
  static const accountDeletionWindow =
      'You can recover your account within 30 days. Your subscription continues during that time.';
  static const accountDeletionInput = 'Type DELETE MY ACCOUNT';
  static const accountRestoreCheck = 'Restore my account';
  static const accountRestore = 'Restore';
  static const accountSignIn = 'Return to sign-in';
  static const accountWindowEnded = 'The recovery window has ended';
  static const accountCancel = 'Cancel';
  static String accountDeletionRequested(String date) =>
      'Deletion requested — you can recover until $date';
  static String accountRecoverUntil(String date) =>
      'Recover your account by $date.';

  static const String appTitle = 'Yoga With Renu Tayal';
  static const String brandHeader = 'Yoga with Renu';

  // Bottom navigation
  static const String navHome = 'Home';
  static const String navVideos = 'Videos';
  static const String navProgress = 'Progress';
  static const String navProfile = 'Profile';

  // Common actions & states
  static const String retry = 'Retry';
  static const String loadingStatus = 'Loading';
  static const String backLabel = 'Back';
  static const String notificationsLabel = 'Notifications';
  static const String offlineBanner =
      'You appear to be offline. Cached view shown.';

  // Login (FR-001, FR-003, FR-004)
  static const String loginSubtitle =
      'Sign in with your mobile number to join today\'s premiere, track streaks, and access free classes.';
  static const String countryCodeIndia = '+91';
  static const String mobileNumberLabel = 'Mobile number';
  static const String mobileNumberHint = '10 digits';
  static const String invalidMobileError =
      'Enter a valid 10-digit mobile number.';
  static const String otpLabel = '6-digit OTP';
  static const String otpHint = '6-digit code';
  static const String invalidOtpError = 'Enter all 6 digits of your OTP.';
  static const String incorrectOtpError =
      'That code is incorrect. Check it and try again.';
  static const String singleDeviceTitle = 'Single-device protection';
  static const String singleDeviceBody =
      'Your account stays active on one device at a time. Signing in here automatically logs out any previous device.';
  static const String verifyAndSignIn = 'Verify & sign in';
  static const String sendOtp = 'Send code';
  static const String resendOtp = 'Resend code';
  static const String otpSent = 'Code sent. It expires in 5 minutes.';
  static const String wrongOtpError =
      'That code is incorrect. Check it and try again.';
  static const String expiredOtpError =
      'That code expired. Request a new code.';
  static const String tooManyOtpAttemptsError =
      'Too many attempts. Try again later.';
  static const String accessRestricted = 'Access restricted';
  static const String rateLimited = 'Please wait before trying again.';
  static const String offlineError =
      'You appear to be offline. Check your connection and try again.';
  static const String authUnavailable =
      'Sign-in is temporarily unavailable. Please try again.';
  static const String sessionReplaced = 'You signed in on another device.';
  static const String dobLabel = 'Date of birth';
  static const String dobHint = 'YYYY-MM-DD';
  static const String policyRequiredError =
      'Please accept each required policy to continue.';

  // Onboarding & Profile Setup (FR-002, FR-006, FR-131)
  static const String onboardingStepLabel = 'Step 2 of 2';
  static const String onboardingSectionLabel = 'Profile setup';
  static const String onboardingTitle = 'Complete your profile';
  static const String onboardingSubtitle =
      'Tell us a few details to finish setting up your student account.';
  static const String fullNameLabel = 'Full name';
  static const String fullNameHint = 'Enter your full name';
  static const String emailLabel = 'Email address';
  static const String emailHint = 'you@example.com';
  static const String ageLabel = 'Age';
  static const String ageHint = 'Years';
  static const String genderLabel = 'Gender';
  static const String policyConsentLabel =
      'I accept the Terms, Privacy Policy, Refund Policy, and Health Disclaimer.';
  static const String policyConsentError =
      'Please accept the policies to continue.';
  static const String mandatoryFieldsError =
      'Please complete all required fields.';
  static const String saveAndContinue = 'Save & continue';

  // Single-Device Security (FR-003, FR-004, FR-015)
  static const String singleDeviceTitleBar = 'Single-device login';
  static const String activeNowBadge = 'Active now';
  static const String accountProtectionTitle = 'Account protection';
  static const String accountProtectionBody =
      'To protect your membership, Yoga With Renu Tayal allows one active device at a time. Signing in on a new phone immediately ends this session and stops any active premiere.';
  static const String keepDeviceActive = 'Keep this device active';
  static const String signOutDevice = 'Sign out of this device';

  // Account Recovery (FR-007..FR-010)
  static const String accountRecoveryTitle = 'Account recovery';
  static const String accountRecoveryBody =
      'Your account is scheduled for deletion. Confirm via mobile OTP within 30 days to restore access.';
  static const String confirmRecoveryAction = 'Confirm account recovery';
  static const String recoveryVerificationUnavailable =
      'Account recovery requires mobile verification. Verification is currently unavailable.';

  // Home Dashboard (FR-012..FR-025, FR-065)
  static const String todaysPremiereBadge = "Today's premiere";
  static const String subscriptionRequiredBadge = 'Subscription needed';
  static const String watchToday = 'Watch today';
  static const String renewToWatch = 'Renew to watch';
  static const String shortcutPremiere = 'Premiere';
  static const String shortcutLibrary = 'Library';
  static const String shortcutProgress = 'Progress';
  static const String shortcutChat = 'Chat';
  static const String yourProgress = 'Your progress';
  static const String analyticsLink = 'Analytics';
  static const String subscriptionSummaryTitle = 'Membership status';
  static const String managePlan = 'Manage plan';

  // Video Library (FR-026..FR-033)
  static const String freeLibraryTitle = 'Free video library';
  static const String searchVideosHint = 'Search videos';
  static const String freeLibraryNotice =
      'Free sessions start from the beginning and do not count toward attendance or streaks.';

  // Video Player (FR-012..FR-025, FR-030)
  static const String premiereSyncLabel = 'Daily premiere preview';
  static const String freeVideoLabel = 'Free library • On-demand';
  static const String midnightCutoffNote =
      'Premiere loops for 24 hours and closes at 12:00 AM IST.';
  static const String premiereControlsNote =
      'Premiere playback uses Play/Pause controls in full-screen landscape.';
  static const String openInstructorChat = 'Ask instructor in chat';

  // Progress & History (FR-061..FR-070)
  static const String monthlyAnalyticsTitle = 'Monthly analytics';
  static const String streakLabel = 'Streak';
  static const String consistencyLabel = 'Consistency';
  static const String watchTimeLabel = 'Watch time';
  static const String attendanceTrackerTitle = 'Attendance tracker';
  static const String attendanceLegend = 'Checkmark = Attended';
  static const String historyLinkLabel = '12-month history';
  static const String practiceHistoryTitle = 'Practice history';
  static const String monthlySummariesTitle = 'Monthly summaries';

  // Chat (FR-071..FR-084)
  static const String chatHeaderTitle = 'Messages';
  static const String chatHeaderSubtitle =
      'Direct support & instructor guidance';
  static const String instructorChatTab = 'Instructor Chat';
  static const String supportChatTab = 'Support Chat';
  static const String chatAttachmentsNote =
      'Attachments: JPG, JPEG, PNG, PDF up to 5 MB • Edit/delete within 15 min';
  static const String chatComposerHint = 'Write a message...';
  static const String deletedMessagePlaceholder = 'This message was deleted';
  static const String deleteMessage = 'Delete';

  // Notifications (FR-085..FR-092)
  static const String markAllRead = 'Mark all read';
  static const String unreadSemantics = 'Unread';

  // Profile, Subscription & Help (FR-005..FR-011, FR-034..FR-060, FR-128..FR-130)
  static const String membershipSection = 'Membership & subscription';
  static const String preferencesSection = 'Preferences & security';
  static const String activeDeviceRow = 'Active device';
  static const String remindersRow = 'Daily reminders';
  static const String remindersSubtitle =
      '6:00 AM & 6:00 PM IST practice alerts';
  static const String helpPoliciesRow = 'Help, FAQs & policies';
  static const String deleteAccountAction = 'Delete account';
  static const String deletionVerificationUnavailable =
      'Account deletion requires mobile verification. Verification is currently unavailable.';
  static const String subscriptionTitle = 'Membership & renewal';
  static const String choosePlanHeading = 'Choose a plan';
  static const String storeBillingNote =
      'Purchased and manually renewed via your app store. No automatic recurring charges.';
  static const String offerCodeLabel = 'Store offer or coupon code';
  static const String applyOfferCode = 'Apply code';
  static const String proceedToStoreCheckout = 'Continue to store checkout';
  static const String checkoutUnavailable =
      'Store checkout is currently unavailable.';
  static const String requestRefundAction = 'Request refund / billing help';
  static const String helpPoliciesTitle = 'Help & policies';
}
