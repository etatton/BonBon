# Download BonBon

These are builds of this fork, [etatton/BonBon](https://github.com/etatton/BonBon), made by the Release workflow in `.github/workflows/release.yml`. Dave Winer's original builds are at [scripting/bonBon](https://github.com/scripting/bonBon/tree/main/download).

### Macintosh download

Download and expand [this zip file](https://github.com/etatton/BonBon/releases/latest/download/mac.zip).

It contains one file, BonBon.

When you run the app, the Mac OS will require that you approve the download before you can run it.

Note: That build is for Apple silicon. For an Intel Mac, use [this zip file](https://github.com/etatton/BonBon/releases/latest/download/mac-intel.zip). Either one needs macOS 13 or later.

If the Mac says the app is damaged or can't be opened, it's because the app isn't signed with an Apple developer certificate. Try to open it once, then go to System Settings, Privacy & Security, and click Open Anyway.

### Linux download

Download and expand [this zip file](https://github.com/etatton/BonBon/releases/latest/download/linux.zip).

It contains one folder, BonBon, which contains the program plus the files it needs beside it.

Launch it as you would any other desktop app.

Note: The Linux build runs only on Intel-type chips.

### Windows download

Download and expand [this zip file](https://github.com/etatton/BonBon/releases/latest/download/windows.zip).

It contains one folder, BonBon, which contains the program plus the files it needs beside it.

Open the folder and double-click on BonBon.exe. There's no installer. 

The first time, Windows shows a blue box, "Windows protected your PC". Click More info, then Run anyway.

It's for 64-bit Windows 10 or 11.

### Raspberry download

Download and expand [this zip file](https://github.com/etatton/BonBon/releases/latest/download/raspberry.zip).

Run the program named BonBon in the folder.

It needs a 64-bit Raspberry Pi system. A 32-bit one can't run it. 


### Building it yourself

In the `code` folder: `npm install`, then `npm start` to run it from source, or `npm run pack` to build the app for the system you're on, in `code/dist`.
