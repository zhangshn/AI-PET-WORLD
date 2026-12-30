const paths = {
  overview:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  world:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 10h4l4 4v6m10-14-4 1-2 3 3 3h5M6 5l3 3h3l1-5",
  tasks:"m3 6 1.4 1.5L7.5 4m-4.5 9 1.4 1.4L7.5 11M3 20l1.4 1.3 3.1-3.5M11 6h10M11 13h10M11 20h10",
  capabilities:"m12 2 5 3v6l-5 3-5-3V5zM7 5l5 3 5-3m-5 3v6m-5-3-5 3v5l5 3 5-3v-5m-10 0 5 3 5-3m-5 3v5m10-11 5 3v5l-5 3-5-3m0-5 5 3 5-3m-5 3v5",
  training:"M12 6a3 3 0 0 0-6 0v1A4 4 0 0 0 4 14a4 4 0 0 0 2 6 3.2 3.2 0 0 0 6-1V6Zm-6 1 2 1m-4 6h3m5-6h4l2-3m-6 8h8m-8 4h4l2 3M18 4h1v1h-1zm2 8h1v1h-1zm-2 8h1v1h-1z",
  reviews:"M3 7V4h4m10 0h4v3M3 17v3h4m10 0h4v-3M2 12Q12 0 22 12 12 24 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  data:"M21 5c0 4-18 4-18 0s18-4 18 0v14c0 4-18 4-18 0V5m0 7c0 4 18 4 18 0",
  runtime:"m2 6 6-3 8 3 6-3v15l-6 3-8-3-6 3zM8 3v15m8-12v15",
  evidence:"M9 3h8l4 4v10H9zM5 7H3v14h13v-1M16 3v5h5",
  control:"M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6",
  archive:"M3 4v6h6M3 10a9 9 0 1 1 1 7m8-10v6l4 2",
  system:"M1 13h5L9 3l5 18 3-10 2 2h4",
  local:"M2 6a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2v11H2zM7 12v4m5-6v6m5-3v3",
  work:"M5 5v15a2 2 0 0 0 2 2h12V3H7q-2 0-2 2Zm-2 2h4m-4 5h4m-4 5h4m4-9h5m-5 5h4",
  inventory:"m12 2 10 5-10 5L2 7zM2 7v11l10 5 10-5V7M12 12v11M7 5l10 5",
  backups:"M2 14h20v7H2zm3-4 5-5m4 0 5 5M6 17.5h1m9 0h2",
  git:"M5 4v12m0 0a3 3 0 1 0 0 6 3 3 0 1 0 0-6m14-8a3 3 0 1 0 0-6 3 3 0 1 0 0 6M8 18c1-6 11-2 11-10",
  documents:"M12 6q-3-4-10-2v15q6-2 10 2 4-4 10-2V4q-7-2-10 2v15M5 9h3m8 0h3m-3 4h2",
  diagrams:"M2 3h8v8H2zm12 11h8v8h-8zM6 11v4q0 3 3 3h5M10 7h5q3 0 3 3v4",
  painting:"M3 5h18v14H3zm0 12 5-5 3 3 5-6 5 6M7 9h1",
  panel:"M3 3h18v18H3zm6 0v18",next:"m9 5 7 7-7 7",search:"M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0m-2 6 6 6",
  bell:"M19 10q0-7-7-7t-7 7q0 5-2 7v1h18v-1q-2-2-2-7M10 21q2 2 4 0",
  screen:"M2 4h20v13H2zm10 13v4m-5 0h10",calendar:"M3 5h18v16H3zM7 2v6m10-6v6M3 10h18m-14 4h1m3 0h1m3 0h1m-9 3h1m3 0h1",
  external:"M5 19 19 5M6 5h13v13",arrow:"M3 12h18m-7-7 7 7-7 7",
  edit:"M2 7h11m6 0h3M2 17h3m6 0h11M13 4h6v6h-6zM5 14h6v6H5z",
  heat:"M9 14V5a3 3 0 1 1 6 0v9a5 5 0 1 1-6 0ZM12 9v8",
  rain:"M14 2q8 9 7 13a7 7 0 1 1-14 0q0-3 7-13ZM4 5q5 6 2 8a3 3 0 0 1-4-4z",
  cloud:"M3 10a4 4 0 0 1 7-4M2 3l1 1M8 1v2m6-1-1 2M2 8h1M7 20a4 4 0 1 1 0-8 6 6 0 0 1 11 0 4 4 0 0 1 0 8z",
  gpu:"M1 3v18m0-15h21v12H1m4 0v3h7v-3m-1-6a3 3 0 1 1-6 0 3 3 0 1 1 6 0m4-2h4m-4 4h4",
  close:"M5 5l14 14M5 19 19 5",bars:"M3 9v6m4-9v12m4-15h10v18H11z",
  pin:"m8 3 10 10m-9-9-3 8-3 2 7 7 2-3 8-3M3 21l4-4",
  up:"m5 15 7-7 7 7",down:"m5 9 7 7 7-7",check:"m4 12 5 5L20 6",
  alert:"M12 2 1 21h22zM12 9v5m0 3v.5",info:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.5"
}
export type IconKey=keyof typeof paths
export function Icon({name,size=17}:{name:IconKey;size?:number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}
export function Logo(){
  return <svg aria-hidden="true" width="32" height="30" viewBox="0 0 32 30"><path fill="#6864eb" d="M1 19 16 10 31 19 16 28Z"/><path fill="#14151a" d="M1 15 16 6 31 15 16 24Z"/><path fill="#9491fe" d="M1 14 16 5 31 14 16 23Z"/><path fill="#14151a" d="M1 10 16 1 31 10 16 19Z"/><path fill="#bfc2ff" d="M1 9 16 0 31 9 16 18Z"/><path fill="#5059bc" d="m7 9 5-5 4 4 4-4 6 6-10 6Z"/><path fill="#9196ff" d="m11 12 9-7 4 5-8 6Z"/></svg>
}
