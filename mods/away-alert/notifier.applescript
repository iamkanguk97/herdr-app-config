-- Arguments: a title and a body to show, or "allow" to only ask for permission. With none, macOS opened this
-- because a notification was clicked.
use framework "Foundation"
use framework "UserNotifications"
use scripting additions

on run
	set args to (current application's NSProcessInfo's processInfo()'s arguments()) as list
	if (count of args) < 2 then
		do shell script "open -b dev.herdr.app"
		return
	end if
	set notifier to current application's UNUserNotificationCenter's currentNotificationCenter()
	if (count of args) is 2 then
		-- 4 is UNAuthorizationOptionAlert. macOS takes its question away when the app that asked quits, so this stays.
		notifier's requestAuthorizationWithOptions:4 completionHandler:(missing value)
		delay 600
		return
	end if
	set message to current application's UNMutableNotificationContent's alloc()'s init()
	message's setTitle:(item 2 of args)
	message's setBody:(item 3 of args)
	set messageId to current application's NSUUID's UUID()'s UUIDString()
	set request to current application's UNNotificationRequest's requestWithIdentifier:messageId content:message trigger:(missing value)
	notifier's addNotificationRequest:request withCompletionHandler:(missing value)
	-- The call returns before macOS has taken the notification.
	delay 1
end run
