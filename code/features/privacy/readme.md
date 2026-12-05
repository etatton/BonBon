# privacy

The hit counter, where the reader can see it.

Each time BonBon starts it makes one request to the counter named in `config.json` (`urlHitCounterServer`, counters.scripting.com as shipped), saying `group=scripting` and `url=` the value of `urlForHitCounter`, the repo's address. Nothing about the reader goes with it, and no cookie; the server sees what any server sees, the IP address and the engine's user-agent line.

This feature adds a section to Preferences, **Privacy**, with one checkbox, *Tell the developer's counter each time BonBon starts*. It's on until the reader turns it off. The description under it is built from the same two config values the request is made from.

The pref is `privacy.flHitCounter`. `index.js` reads it where it calls `hitCounter`, which moved a few lines down in `startup`, to after `bonbon.start ()`, since that's what loads the prefs. When the pref is false no request is made. Turning it off takes effect at the next start; this run's hit has been sent.

`code/test/privacy.js` starts the app with the pref off and checks the fixture server's `/hello` is never asked for, then with it on, and then turns it off in the Preferences panel.
