# Web update (new features + new design) - copy these files over your web project (same paths), then:

    npm install              # adds the `qrcode` package (QR login)
    npm run build            # or: npm run dev

Environment (.env.local) - see .env.example:
    NEXT_PUBLIC_ANDROID_APK_URL=/hey-now-bd.apk     # put your APK in  public/hey-now-bd.apk  (or a full https link)
    NEXT_PUBLIC_PLAY_STORE_URL=                      # optional
    NEXT_PUBLIC_IOS_APP_URL=                         # optional
Leave a line empty to hide that option.

Deploy the UPDATED API first (heynowbd_backend_update.zip): this web version uses its new endpoints.

Files:
.env.example
app/(auth)/login/page.tsx
app/(main)/calls/page.tsx
app/(main)/chats/page.tsx
app/(main)/communities
app/(main)/contacts/page.tsx
app/(main)/join
app/(main)/layout.tsx
app/(main)/settings/page.tsx
app/(main)/starred
app/(main)/status/page.tsx
app/globals.css
app/layout.tsx
components/Avatar.tsx
components/ChannelsModal.tsx
components/ChatList.tsx
components/ChatWindow.tsx
components/ContactInfo.tsx
components/DownloadApp.tsx
components/ForwardModal.tsx
components/GifPicker.tsx
components/HeroDevices.tsx
components/InviteJoin.tsx
components/LinkPreview.tsx
components/MessageBubble.tsx
components/MessageInfoModal.tsx
components/MonumentArt.tsx
components/NewChatModal.tsx
components/NotificationToggle.tsx
components/PollModal.tsx
components/ProfileForm.tsx
components/RealtimeBridge.tsx
components/SettingsSections.tsx
components/Sidebar.tsx
components/StoryViewer.tsx
components/TopBar.tsx
lib/call-manager.ts
lib/chat-actions.ts
lib/chat-store.ts
lib/format.ts
lib/invite.ts
lib/login-i18n.ts
lib/open-chat.ts
lib/starred-store.ts
lib/types.ts
package-lock.json
package.json
public/favicon.png
public/icon-192.png
public/logo-bubble.png
public/logo-outline.png
public/logo.png
public/sw.js
