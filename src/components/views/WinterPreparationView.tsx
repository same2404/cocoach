import React from 'react';
import { CloudSnow } from 'lucide-react';
import { SummerPrepUnit } from '../../types';
import { PreparationView } from './PreparationView';
import { DEFAULT_WINTER_PREP_START } from '../../utils/duplicatePreparation';

interface WinterPreparationViewProps {
  data: SummerPrepUnit[];
  onAddOrUpdate: (item: SummerPrepUnit) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  isEditing?: boolean;
  setToast?: (toast: { message: string; id: number }) => void;
  opponents?: { id: string, name: string }[];
  startDate?: string;
  endDate?: string;
}

export const WinterPreparationView: React.FC<WinterPreparationViewProps> = ({
  data,
  onAddOrUpdate,
  onDelete,
  isEditing = false,
  setToast,
  opponents = [],
  startDate: configuredStartDate,
  endDate: configuredEndDate
}) => {
  const startDate = configuredStartDate || DEFAULT_WINTER_PREP_START;
  const endDate = configuredEndDate || '2027-03-16';

  return (
    <PreparationView
      title="Winter-Vorbereitung"
      subtitle={`Vorbereitungsplan ${startDate} - ${endDate}`}
      icon={<CloudSnow size={14} className="text-blue-400" />}
      startDate={startDate}
      endDate={endDate}
      data={data}
      onAddOrUpdate={onAddOrUpdate}
      onDelete={onDelete}
      isEditing={isEditing}
      setToast={setToast}
      opponents={opponents}
      config={{
        showAthletik: false,
        showVormittag: false,
        showIndividual: false,
        showVideo: false,
        showTraining: false,
        showOpponent: true,
        showStartEnd: true
      }}
    />
  );
};
