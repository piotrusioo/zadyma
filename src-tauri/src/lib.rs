mod cfg;
mod friends;
mod gsi;
mod guides;
mod journal;
mod kv;
mod maps;
mod pack;
mod phone;
mod review;
mod smokes;
mod steam;
mod store;
mod update;
mod worth;

use smokes::{Smoke, Tactic, Training};
use std::path::PathBuf;
use steam::{FoundConfig, paths};
use tauri::{AppHandle, Manager, ipc::Response};

type Res<T> = Result<T, String>;

fn data_dir(app: &AppHandle) -> Res<PathBuf> {
    #[cfg(debug_assertions)]
    if let Some(p) = std::env::var_os("KONF_DATA") {
        return Ok(p.into());
    }
    app.path().app_data_dir().map_err(|e| e.to_string())
}

fn csgo_dir(account: Option<String>) -> Res<PathBuf> {
    Ok(paths(account)?.game_cfg.parent().ok_or("Nie widzę folderu gry.")?.to_path_buf())
}

#[tauri::command(async)]
fn find_config(account_id: Option<String>) -> Res<FoundConfig> {
    steam::find(account_id)
}

#[tauri::command(async)]
fn save_changes(app: AppHandle, account_id: String, changes: store::Changes) -> Res<FoundConfig> {
    let id = Some(account_id);
    let taken = steam::find(id.clone())?.binds;
    store::apply(&paths(id.clone())?, &data_dir(&app)?, changes, &taken, steam::game_running())?;
    steam::find(id)
}

#[tauri::command(async)]
fn list_backups(app: AppHandle) -> Res<Vec<store::Backup>> {
    Ok(store::backups(&data_dir(&app)?))
}

#[tauri::command(async)]
fn restore_backup(app: AppHandle, account_id: String, id: String) -> Res<FoundConfig> {
    store::restore(&paths(Some(account_id.clone()))?, &data_dir(&app)?, &id, steam::game_running())?;
    steam::find(Some(account_id))
}

#[tauri::command(async)]
fn map_radar(map: String) -> Res<Response> {
    maps::radar(&csgo_dir(None)?, &map).map(Response::new).ok_or("Nie mogę odczytać tej mapki z plików gry.".into())
}

#[tauri::command(async)]
fn map_view(name: String) -> Res<Response> {
    maps::view(&csgo_dir(None)?, &name).map(Response::new).ok_or("Nie mogę odczytać widoku tej mapy z plików gry.".into())
}

#[tauri::command(async)]
fn map_overview(map: String) -> Res<maps::Overview> {
    maps::overview(&csgo_dir(None)?, &map).ok_or("Gra nie ma danych tej mapki.".into())
}

#[tauri::command(async)]
fn official_smokes(map: String) -> Res<Vec<guides::Guide>> {
    Ok(guides::read(&csgo_dir(None)?, &map))
}

#[tauri::command(async)]
fn list_smokes(app: AppHandle) -> Res<Vec<Smoke>> {
    smokes::list(&data_dir(&app)?)
}

#[tauri::command(async)]
fn save_smokes(app: AppHandle, smokes: Vec<Smoke>) -> Res<()> {
    smokes::save(&data_dir(&app)?, &smokes)
}

/// Przygotowuje teleport. Pierwsze użycie dodaje też klawisz smoka.
#[tauri::command(async)]
fn load_smoke(app: AppHandle, account_id: String, smoke: Smoke) -> Res<FoundConfig> {
    let id = Some(account_id);
    let found = steam::find(id.clone())?;
    let paths = paths(id.clone())?;
    if found.smoke_key.is_none() {
        store::add_keys(&paths, &data_dir(&app)?, &found.binds, &[cfg::RELOAD, cfg::SMOKE])?;
    }
    smokes::load(&paths.game_cfg, &smoke)?;
    steam::find(id)
}

#[tauri::command(async)]
fn enable_map_detection() -> Res<()> {
    gsi::enable(&paths(None)?.game_cfg)
}

#[tauri::command(async)]
fn round_hints(account_id: String, on: bool) -> Res<FoundConfig> {
    gsi::set_hints(&paths(None)?.game_cfg, on)?;
    steam::find(Some(account_id))
}

/// Przygotowuje oba klawisze treningu. Pierwsze użycie dodaje je do konfigu i włącza GSI.
#[tauri::command(async)]
fn train(app: AppHandle, account_id: String, current: Option<Smoke>, next: Smoke, step: u32) -> Res<FoundConfig> {
    let id = Some(account_id);
    let found = steam::find(id.clone())?;
    let paths = paths(id.clone())?;
    if found.smoke_key.is_none() || found.next_key.is_none() {
        store::add_keys(&paths, &data_dir(&app)?, &found.binds, &[cfg::RELOAD, cfg::SMOKE, cfg::NEXT])?;
    }
    if !found.map_detection {
        gsi::enable(&paths.game_cfg)?;
    }
    smokes::train(&paths.game_cfg, current.as_ref(), &next, step)?;
    steam::find(id)
}

#[tauri::command(async)]
fn end_training() -> Res<()> {
    smokes::end_training(&paths(None)?.game_cfg)
}

#[tauri::command(async)]
fn load_training(app: AppHandle) -> Res<Training> {
    smokes::training(&data_dir(&app)?)
}

#[tauri::command(async)]
fn save_training(app: AppHandle, training: Training) -> Res<()> {
    smokes::save_training(&data_dir(&app)?, &training)
}

#[tauri::command(async)]
fn review_config(account_id: String) -> Res<Vec<review::Issue>> {
    if steam::game_running() {
        return Err("Zamknij CS2, żeby sprawdzić konfig. Przy włączonej grze aplikacja nie zagląda do jej plików z kodem.".into());
    }
    let id = Some(account_id);
    review::review(&paths(id.clone())?, &steam::find(id)?.binds)
}

#[tauri::command(async)]
fn disable_lines(app: AppHandle, account_id: String, lines: Vec<review::Line>) -> Res<FoundConfig> {
    let id = Some(account_id);
    review::disable(&paths(id.clone())?, &data_dir(&app)?, &lines)?;
    steam::find(id)
}

#[tauri::command(async)]
fn list_games(app: AppHandle) -> Res<Vec<journal::Game>> {
    journal::list(&data_dir(&app)?)
}

#[tauri::command(async)]
fn delete_game(app: AppHandle, id: u64) -> Res<Vec<journal::Game>> {
    journal::delete(&data_dir(&app)?, id)
}

#[tauri::command(async)]
fn inventory_worth(app: AppHandle, account_id: String, force: bool) -> Res<worth::Worth> {
    worth::read(&data_dir(&app)?, &account_id, force)
}

#[tauri::command(async)]
fn friends_ranking(app: AppHandle, account_id: String, start: bool) -> Res<friends::Ranking> {
    friends::ranking(&data_dir(&app)?, &account_id, start)
}

#[tauri::command(async)]
fn friend_items(app: AppHandle, account_id: String, id: String) -> Res<Vec<worth::Item>> {
    friends::items(&data_dir(&app)?, &account_id, &id)
}

#[tauri::command(async)]
fn phone_state() -> phone::State {
    phone::state()
}

#[tauri::command(async)]
fn phone_switch(app: AppHandle, on: bool) -> Res<phone::State> {
    if on { phone::start(app.clone(), data_dir(&app)?) } else { phone::stop(&data_dir(&app)?) }
}

#[tauri::command(async)]
fn list_tactics(app: AppHandle) -> Res<Vec<Tactic>> {
    smokes::tactics(&data_dir(&app)?)
}

#[tauri::command(async)]
fn save_tactics(app: AppHandle, tactics: Vec<Tactic>) -> Res<()> {
    smokes::save_tactics(&data_dir(&app)?, &tactics)
}

/// Zapisuje paczkę w Pobranych i oddaje ścieżkę.
#[tauri::command(async)]
fn write_pack(app: AppHandle, pack: pack::Pack) -> Res<PathBuf> {
    #[cfg(debug_assertions)]
    if std::env::var_os("KONF_DATA").is_some() {
        return pack::write(&data_dir(&app)?, pack);
    }
    pack::write(&app.path().download_dir().map_err(|e| e.to_string())?, pack)
}

#[tauri::command(async)]
fn read_pack(text: String) -> Res<pack::Pack> {
    pack::read(&text)
}

#[tauri::command(async)]
fn check_update() -> Res<update::Status> {
    update::check()
}

/// Po sprawdzeniu pliku zamyka aplikację, a instalator uruchamia nową.
#[tauri::command(async)]
fn install_update(app: AppHandle) -> Res<()> {
    update::install(&update::download(&data_dir(&app)?)?)?;
    app.exit(0);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let data = data_dir(app.handle())?;
            gsi::listen(app.handle().clone(), data.clone());
            phone::resume(app.handle().clone(), data);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            find_config, save_changes, list_backups, restore_backup, map_radar, map_view, map_overview, official_smokes,
            list_smokes, save_smokes, load_smoke, enable_map_detection, round_hints, train, end_training, load_training, save_training,
            review_config, disable_lines, list_games, delete_game,
            list_tactics, save_tactics, write_pack, read_pack, inventory_worth, friends_ranking, friend_items, phone_state, phone_switch,
            check_update, install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
