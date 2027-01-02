# Admin re-authentication policy

All admin actions require a valid staff session, the relevant permission, CSRF protection, and an audit event. Fresh re-authentication is an additional control only for the critical actions below.

## Fresh re-authentication required

- Staff invite, edit, disable, and enable.
- Role create, edit, archive, and restore.
- Student suspend, lift suspension, block, and unblock.
- Policy publish.
- Media delete.
- Free-video delete.
- Future price, promo, refund, subscription-adjustment, and export actions.

## Fresh re-authentication not required

- FAQ and FAQ category create, edit, publish, unpublish, archive, and restore.
- Policy draft create, edit, and discard.
- All other media, premiere, and free-video actions.
