import {
  MachineOutlinedSVG,
  MaintenanceSVG,
  OperationGuideSVG,
  ProjectLayersSVG,
} from '@/icons/generated';
import type { Category } from '@/services/supportChat';
import styles from '../index.less';

const icons = [OperationGuideSVG, MachineOutlinedSVG, MaintenanceSVG, ProjectLayersSVG];

interface Props {
  categories: Category[];
  disabled: boolean;
  onSelect: (category: Category) => void;
}

export function Topics({ categories, disabled, onSelect }: Props) {
  return (
    <div className={styles.topics}>
      {categories.map((category, i) => {
        const Icon = icons[i % icons.length];
        return (
          <button
            type="button"
            key={category.id}
            disabled={disabled}
            onClick={() => onSelect(category)}
          >
            <Icon width={16} height={16} aria-hidden />
            {category.label}
          </button>
        );
      })}
    </div>
  );
}
