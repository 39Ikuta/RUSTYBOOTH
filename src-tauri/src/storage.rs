use base64::{engine::general_purpose::STANDARD, Engine};
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::{
    env, fs,
    io::Write,
    path::{Path, PathBuf},
    sync::LazyLock,
    time::Duration,
};
use tauri::WebviewWindow;

type Result<T> = std::result::Result<T, String>;
const LIMIT: usize = 16 * 1024 * 1024;
static PRINT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"^PHOTOBOOTH-(Strip|Polaroid)-([0-9]{13})(?:-(e[0-9a-f]{12}))?\.(png|jpeg)$",
    )
    .unwrap()
});

#[derive(Serialize, Deserialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    local_folder: String,
    folder: String,
    link: String,
}

fn operator(window: &WebviewWindow) -> Result<()> {
    if window.label() != "main" {
        return Err("Operator window required".into());
    }
    Ok(())
}

fn config() -> Result<PathBuf> {
    Ok(
        PathBuf::from(env::var_os("LOCALAPPDATA").ok_or("Windows profile unavailable")?)
            .join("app.rustybooth.desktop")
            .join("storage.json"),
    )
}

fn path(input: &str) -> Result<String> {
    let s = input.trim().trim_matches('"').replace('/', "\\");
    let s = s.trim_end_matches('\\');
    let bytes = s.as_bytes();
    if bytes.len() < 4
        || !bytes[0].is_ascii_alphabetic()
        || &bytes[1..3] != b":\\"
        || s[3..].split('\\').any(|c| {
            c.is_empty()
                || c.ends_with(['.', ' '])
                || c.chars().any(|v| v.is_control() || ":*?\"<>|".contains(v))
        })
    {
        return Err("Choose a full Windows folder path with a drive letter.".into());
    }
    Ok(s.to_owned())
}

fn read() -> Result<Settings> {
    match fs::read(config()?) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|_| "Check Save locations.".into()),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(Settings {
            local_folder: PathBuf::from(
                env::var_os("USERPROFILE").ok_or("Missing Windows profile")?,
            )
            .join("Downloads")
            .join("Photobooth")
            .to_string_lossy()
            .into_owned(),
            folder: String::new(),
            link: String::new(),
        }),
        Err(_) => Err("Cannot read Save locations.".into()),
    }
}

fn drive_id(file: &Path) -> Result<String> {
    let mut stream = file.as_os_str().to_owned();
    stream.push(":user.drive.id");
    let value = fs::read_to_string(stream).unwrap_or_default();
    let id = value.trim();
    if !(10..=100).contains(&id.len())
        || !id
            .bytes()
            .all(|v| v.is_ascii_alphanumeric() || matches!(v, b'_' | b'-'))
    {
        return Err("Select a streamed folder and check Google Drive for desktop.".into());
    }
    Ok(id.to_owned())
}

fn verified_folder(settings: &Settings) -> Result<PathBuf> {
    let folder = PathBuf::from(path(&settings.folder)?);
    if !folder.is_dir()
        || settings.link
            != format!(
                "https://drive.google.com/drive/folders/{}",
                drive_id(&folder)?
            )
    {
        return Err("Drive folder changed or unavailable.".into());
    }
    Ok(folder)
}

fn configure(mut s: Settings) -> Result<Settings> {
    s.local_folder = path(&s.local_folder)?;
    s.link = s.link.trim().into();
    if !s.folder.trim().is_empty() {
        s.folder = path(&s.folder)?;
        if s.folder.eq_ignore_ascii_case(&s.local_folder) {
            return Err("Choose separate PC and Drive folders.".into());
        }
        let id = drive_id(Path::new(&s.folder))?;
        let pattern =
            format!(r"^https://drive\.google\.com/drive/(?:u/[0-9]+/)?folders/{id}/?(?:[?#].*)?$");
        if !s.link.is_empty() && !Regex::new(&pattern).unwrap().is_match(&s.link) {
            return Err("That link does not match the selected Drive folder.".into());
        }
        s.link = format!("https://drive.google.com/drive/folders/{id}");
        verified_folder(&s)?;
    } else {
        if !s.link.is_empty() {
            return Err("Add the streamed path too, or clear the link for local saving.".into());
        }
        s.folder.clear();
    }
    fs::create_dir_all(&s.local_folder).map_err(|_| "Cannot open the local photo folder.")?;
    let file = config()?;
    let tmp = file.with_extension("tmp");
    fs::create_dir_all(file.parent().unwrap())
        .and_then(|_| fs::write(&tmp, serde_json::to_vec(&s)?))
        .and_then(|_| fs::rename(tmp, file))
        .map_err(|_| "Cannot save these locations.")?;
    Ok(s)
}

#[tauri::command]
pub async fn settings(window: WebviewWindow, input: Option<Settings>) -> Result<Settings> {
    operator(&window)?;
    match input {
        Some(s) => configure(s),
        None => read(),
    }
}

#[tauri::command]
pub async fn drive_ready(window: WebviewWindow) -> Result<bool> {
    operator(&window)?;
    Ok(verified_folder(&read()?).is_ok())
}

#[tauri::command]
pub async fn open_album(window: WebviewWindow) -> Result<()> {
    operator(&window)?;
    let s = read()?;
    verified_folder(&s)?;
    std::process::Command::new("explorer.exe")
        .arg(s.link)
        .spawn()
        .map_err(|_| "Cannot open Drive.")?;
    Ok(())
}

#[tauri::command]
pub async fn pick_folder(window: WebviewWindow) -> Result<Option<String>> {
    operator(&window)?;
    Ok(rfd::FileDialog::new()
        .pick_folder()
        .map(|f| f.to_string_lossy().into_owned()))
}

fn belongs(name: &str, event: &str) -> bool {
    PRINT
        .captures(name)
        .is_some_and(|c| c.get(3).map_or("", |m| m.as_str()) == event)
}

fn bytes(name: &str, content: &str) -> Result<Vec<u8>> {
    if !PRINT.is_match(name) || content.len() > LIMIT * 4 / 3 + 4 {
        return Err("Invalid photo.".into());
    }
    let image = STANDARD
        .decode(content)
        .map_err(|_| "Invalid photo data.")?;
    let signature: &[u8] = if name.ends_with(".png") {
        b"\x89PNG\r\n\x1a\n"
    } else {
        b"\xff\xd8\xff"
    };
    if !(16..=LIMIT).contains(&image.len()) || !image.starts_with(signature) {
        return Err("Check photo format or size.".into());
    }
    Ok(image)
}

fn create_print(file: &Path, image: &[u8]) -> Result<()> {
    let mut out = fs::File::create_new(file).map_err(|_| "File exists or folder unavailable.")?;
    if out.write_all(image).and_then(|_| out.flush()).is_err() {
        drop(out);
        let _ = fs::remove_file(file);
        return Err("Cannot finish writing photo.".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn write_print(
    window: WebviewWindow,
    storage: Settings,
    name: String,
    content: String,
    drive: bool,
) -> Result<()> {
    operator(&window)?;
    if read()? != storage {
        return Err("Save locations changed. Retry.".into());
    }
    let data = bytes(&name, &content)?;
    let folder = if drive {
        verified_folder(&storage)?
    } else {
        let dir = PathBuf::from(path(&storage.local_folder)?);
        fs::create_dir_all(&dir).map_err(|_| "Local folder unavailable.")?;
        dir
    };
    create_print(&folder.join(name), &data)
}

#[tauri::command]
pub async fn save_as(window: WebviewWindow, name: String, content: String) -> Result<bool> {
    operator(&window)?;
    let (data, ext) = if name == "Photobooth-event.json" {
        if content.len() > 4_500_000 || serde_json::from_str::<serde_json::Value>(&content).is_err()
        {
            return Err("Invalid event file.".into());
        }
        (content.into_bytes(), "json")
    } else {
        (
            bytes(&name, &content)?,
            if name.ends_with(".png") {
                "png"
            } else {
                "jpeg"
            },
        )
    };
    if let Some(file) = rfd::FileDialog::new()
        .set_file_name(&name)
        .add_filter(ext, &[ext])
        .save_file()
    {
        if !file
            .extension()
            .is_some_and(|v| v.eq_ignore_ascii_case(ext))
        {
            return Err("Keep the original file extension.".into());
        }
        fs::write(file, data).map_err(|_| "Cannot save that file.")?;
        return Ok(true);
    }
    Ok(false)
}

fn album_folder(s: &Settings) -> Result<PathBuf> {
    if s.folder.is_empty() {
        Ok(path(&s.local_folder)?.into())
    } else {
        verified_folder(s)
    }
}

#[tauri::command]
pub async fn list_prints(window: WebviewWindow, event: String) -> Result<Vec<String>> {
    operator(&window)?;
    let dir = album_folder(&read()?)?;
    if !dir.exists() {
        return Ok(vec![]);
    }
    let mut files = fs::read_dir(dir)
        .map_err(|_| "Album unavailable.")?
        .flatten()
        .filter(|f| f.file_type().is_ok_and(|t| t.is_file()))
        .filter_map(|f| f.file_name().into_string().ok())
        .filter(|n| belongs(n, &event))
        .collect::<Vec<_>>();
    files.sort_by_cached_key(|n| std::cmp::Reverse(PRINT.captures(n).unwrap()[2].to_string()));
    files.truncate(60);
    Ok(files)
}

fn checked_file(folder: PathBuf, name: &str, event: &str) -> Result<PathBuf> {
    if !belongs(name, event) {
        return Err("Not part of this event.".into());
    }
    let file = folder.join(name);
    if !fs::symlink_metadata(&file).is_ok_and(|m| m.is_file() && m.len() <= LIMIT as u64) {
        return Err("Photo unavailable.".into());
    }
    Ok(file)
}

#[tauri::command]
pub async fn read_print(
    window: WebviewWindow,
    name: String,
    event: String,
) -> Result<tauri::ipc::Response> {
    operator(&window)?;
    let file = checked_file(album_folder(&read()?)?, &name, &event)?;
    fs::read(file)
        .map(tauri::ipc::Response::new)
        .map_err(|_| "Photo unavailable.".into())
}

async fn viewer(file: &Path, name: &str) -> Result<String> {
    let id = drive_id(file)?;
    if id.len() < 20 {
        return Err("Sync pending.".into());
    }
    let url = format!("https://drive.google.com/file/d/{id}/view");
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(|_| "Viewer unavailable.")?;
    let response = client
        .get(&url)
        .send()
        .await
        .map_err(|_| "Drive offline.")?;
    if response.status().is_success() && response.text().await.unwrap_or_default().contains(name) {
        Ok(url)
    } else {
        Err("Sync or sharing pending.".into())
    }
}

#[tauri::command]
pub async fn print_link(window: WebviewWindow, name: String, event: String) -> Result<String> {
    operator(&window)?;
    let file = checked_file(verified_folder(&read()?)?, &name, &event)?;
    viewer(&file, &name).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restrict_prints() {
        let name = "PHOTOBOOTH-Strip-1234567890123-e123456789abc.png";
        assert!(belongs(name, "e123456789abc"));
        assert!(!belongs(&format!("other-{name}"), "e123456789abc"));
        assert!(!belongs(name, ""));
        assert!(!belongs(&format!("../{name}"), "e123456789abc"));
        assert!(bytes(name, "dGVzdA==").is_err());
        assert!(path(r"C:\Booth\..\elsewhere").is_err());
        assert!(path(r"C:\Booth\image:stream").is_err());
        assert!(path(r"H:\My Drive\Pics").is_ok());
    }
    #[test]
    fn never_replace() {
        let path = env::temp_dir().join(format!("booth-{}.test", std::process::id()));
        create_print(&path, b"first").unwrap();
        assert!(create_print(&path, b"second").is_err());
        assert_eq!(fs::read(&path).unwrap(), b"first");
        fs::remove_file(path).unwrap();
    }
}
