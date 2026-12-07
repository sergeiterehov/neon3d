import { Menu } from '@mantine/core';
import { useUIStore } from '../store/uiStore';
import { ObjectMenuItems } from './ObjectMenuItems';

/** Context menu for the 3D preview, mirroring the object tree entries. */
export function CanvasContextMenu() {
  const menu = useUIStore((state) => state.canvasMenu);
  const setCanvasMenu = useUIStore((state) => state.setCanvasMenu);
  if (!menu) return null;
  return (
    <Menu
      opened
      onChange={(opened) => {
        if (!opened) setCanvasMenu(null);
      }}
      position="bottom-start"
      withinPortal
      withArrow
      shadow="md"
    >
      <Menu.Target>
        <span style={{ position: 'fixed', left: menu.x, top: menu.y, width: 1, height: 1 }} />
      </Menu.Target>
      <Menu.Dropdown>
        <ObjectMenuItems value={menu.value} />
      </Menu.Dropdown>
    </Menu>
  );
}
