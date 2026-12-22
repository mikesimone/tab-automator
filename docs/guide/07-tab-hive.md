# 7. Close forgotten tabs and bring them back (Tab Hive)

[← Back to the guide](README.md)

If you're the kind of person with 60 tabs open, this one's for you. **Tab Hive** quietly closes tabs you haven't looked at in a while. Nothing is lost: every tab it closes is saved in a list, and you can reopen any of them with one click.

Tab Hive is **off** until you turn it on.

## Turn it on

1. Open the settings page (click the ⚙️ gear in the side panel).
2. Click **🍯 Tab Hive** in the menu on the left, then **⚙️ Settings & Reject List**.
3. Turn on **Enable Auto-Close**.
4. In **Timeout (minutes)**, type how long a tab can sit unused before it's closed. For example, `120` closes tabs you haven't opened in 2 hours. You can pick anything from 1 minute to 1,440 minutes (24 hours).

![Tab Hive settings and the list of websites it never closes](images/options-tab-hive-settings.png)

You'll find the same switch under **⚙️ Settings → Tab Management**.

The countdown for a tab starts when you leave it, and starts over each time you open it again or the page reloads. All countdowns also start over when you close and reopen your browser.

## What Tab Hive never closes

- The tab you're looking at.
- **Pinned** tabs. (So pin anything you want to keep open all day. See [Everything a rule can do](04-what-a-rule-can-do.md#the-switches).)
- Anything on your **Reject List** (see below).
- Websites you skip in **Lightweight Mode**, unless you turned off **Apply to Tab Hive** there. See [Settings](11-settings.md).
- Browser pages, like Chrome's own settings page.

## Get a closed tab back

Click the Tab Automator button on your toolbar and choose the **🍯 Tab Hive** tab at the top of the side panel. You'll see every tab that was closed, listed under the tab group it was in, with how long ago it was closed. Tabs that weren't in a group are at the bottom, under **Not in a group**.

![Closed tabs in the side panel, listed by tab group, each with a small picture of the page](images/panel-tab-hive.png)

- Click **Restore** to open a tab again. It goes back into its tab group and disappears from the list.
- Click a **picture** to see it bigger.
- Want the list sorted by website instead? Change **By tab group** to **By website**.
- Click the **✕** to remove a tab from the list without opening it.
- Type in **Search tabs** to find a tab by its name, address, or tab group.
- Click **Clear All** to empty the list.

The same list is on the settings page under **🍯 Tab Hive → Closed Tabs**. There's no limit: a tab stays in Tab Hive until you restore it or remove it.

## Page pictures

The small pictures help you spot the page you're after. Here's what to know about them:

- **They stay on your computer.** They aren't synced to your other computers, and they aren't in your backups.
- **They're taken while you're on the page.** Your browser can't take a picture of a tab that isn't showing. So while auto-close is on, Tab Hive keeps one recent picture of each open tab, and throws it away if you close the tab yourself.
- **Some tabs say "No picture".** That happens if the tab was never opened on screen, or if it was closed before this feature existed.
- **Private pages:** Tab Hive doesn't take pictures of pinned tabs, incognito tabs, or websites on your Reject List. If you send a Reject List page to Tab Hive yourself, it does get a picture.

To stop taking pictures, go to **🍯 Tab Hive → ⚙️ Settings & Reject List** and turn off **Save a picture of each page**. Pictures already in the list stay until you restore or remove those tabs.

## The Reject List: websites that are never closed

Some tabs should stay open no matter what, like your email or a music player. Add them to the Reject List.

**The quick way:** right-click anywhere on the page and choose **🚫 Exclude from Tab Hive**, then:

- **🌐 Exclude this domain** to protect the whole website, or
- **🔗 Exclude this URL** to protect just this one page.

**The long way:** in **🍯 Tab Hive → ⚙️ Settings & Reject List**, click **Add Pattern**, choose **Domain** (a website, like `github.com`) or **URL** (one exact page), type it in, and click **Add**.

To take something off the list, click the **✕** next to it.

## Put a tab away yourself

Done with a tab for now, but want to come back to it later? Right-click on the page and choose **🍯 Send to Tab Hive**. The tab closes and goes into the list, just as if Tab Hive had closed it.

[Next: Windows, workspaces and saved sessions →](08-windows-and-sessions.md)
