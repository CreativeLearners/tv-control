param([switch]$Unmute, [double]$Level = -1)

$src = @'
using System;
using System.Runtime.InteropServices;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E"), ClassInterface(ClassInterfaceType.None)]
internal class MMDeviceEnumeratorClass { }

[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IMMDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(int dataFlow, int dwStateMask, IntPtr ppDevices);
    [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
}

[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
}

[ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioEndpointVolume {
    [PreserveSig] int RegisterControlChangeNotify(IntPtr pNotify);
    [PreserveSig] int UnregisterControlChangeNotify(IntPtr pNotify);
    [PreserveSig] int GetChannelCount(out int pnChannelCount);
    [PreserveSig] int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
    [PreserveSig] int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
    [PreserveSig] int GetMasterVolumeLevel(out float pfLevelDB);
    [PreserveSig] int GetMasterVolumeLevelScalar(out float pfLevel);
    [PreserveSig] int SetChannelVolumeLevel(uint channelNumber, float fLevelDB, ref Guid pguidEventContext);
    [PreserveSig] int SetChannelVolumeLevelScalar(uint channelNumber, float fLevel, ref Guid pguidEventContext);
    [PreserveSig] int GetChannelVolumeLevel(uint channelNumber, out float pfLevelDB);
    [PreserveSig] int GetChannelVolumeLevelScalar(uint channelNumber, out float pfLevel);
    [PreserveSig] int SetMute(int bMute, ref Guid pguidEventContext);
    [PreserveSig] int GetMute(out int pbMute);
}

public static class AudioCtl {
    private static IAudioEndpointVolume GetVolume() {
        var en = (IMMDeviceEnumerator)(new MMDeviceEnumeratorClass());
        IMMDevice dev;
        int hr = en.GetDefaultAudioEndpoint(0, 1, out dev);
        if (hr < 0) throw new Exception("GetDefaultAudioEndpoint hr=" + hr.ToString("X8"));
        Guid iid = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
        object obj;
        hr = dev.Activate(ref iid, 23, IntPtr.Zero, out obj);
        if (hr < 0) throw new Exception("Activate hr=" + hr.ToString("X8"));
        return (IAudioEndpointVolume)obj;
    }
    public static string Status() {
        var v = GetVolume();
        int mute; float level; int ch;
        int hr = v.GetChannelCount(out ch);
        if (hr < 0) throw new Exception("GetChannelCount hr=" + hr.ToString("X8"));
        hr = v.GetMute(out mute);
        if (hr < 0) throw new Exception("GetMute hr=" + hr.ToString("X8"));
        hr = v.GetMasterVolumeLevelScalar(out level);
        if (hr < 0) throw new Exception("GetLevel hr=" + hr.ToString("X8"));
        return "CH=" + ch + " MUTE=" + (mute != 0) + " LEVEL=" + Math.Round(level * 100, 1) + "%";
    }
    public static string Unmute(double level) {
        var v = GetVolume();
        Guid ctx = Guid.Empty;
        int mute; float cur;
        v.GetMute(out mute);
        v.GetMasterVolumeLevelScalar(out cur);
        int hr = v.SetMute(0, ref ctx);
        if (hr < 0) throw new Exception("SetMute hr=" + hr.ToString("X8"));
        if (level >= 0) {
            hr = v.SetMasterVolumeLevelScalar((float)(level / 100.0), ref ctx);
            if (hr < 0) throw new Exception("SetLevel hr=" + hr.ToString("X8"));
        } else if (cur <= 0.001) {
            v.SetMasterVolumeLevelScalar(0.5f, ref ctx);
        }
        int m2; float l2;
        v.GetMute(out m2);
        v.GetMasterVolumeLevelScalar(out l2);
        return "AFTER: MUTE=" + (m2 != 0) + " LEVEL=" + Math.Round(l2 * 100, 1) + "% (was MUTE=" + (mute != 0) + " LEVEL=" + Math.Round(cur * 100, 1) + "%)";
    }
}
'@

try {
    Add-Type -TypeDefinition $src -ErrorAction Stop
    Write-Output ("BEFORE: " + [AudioCtl]::Status())
    if ($Unmute) {
        Write-Output ([AudioCtl]::Unmute($Level))
    }
} catch {
    Write-Output ("ERR: " + $_.Exception.Message)
    exit 1
}
