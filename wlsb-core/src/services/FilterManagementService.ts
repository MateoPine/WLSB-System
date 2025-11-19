import { EventFilter, EventFilterAttributes } from '../models/EventFilter';
import EventFilterService from './EventFilterService';
import OutboxRepository from '../repositories/OutboxRepository';
import { sequelize } from '../config/database';

/**
 * Input para crear un filtro
 */
export interface CreateFilterInput {
  filterType: 'league' | 'sport' | 'country';
  filterValue: string;
  isActive?: boolean;
}

/**
 * Input para actualizar un filtro
 */
export interface UpdateFilterInput {
  filterValue?: string;
  isActive?: boolean;
}

/**
 * Output de operaciones de filtro
 */
export interface FilterOutput {
  success: boolean;
  filter?: EventFilterAttributes;
  message?: string;
  error?: string;
}

/**
 * Output para listar filtros
 */
export interface ListFiltersOutput {
  success: boolean;
  filters: EventFilterAttributes[];
  total: number;
}

/**
 * Servicio para gestionar filtros de eventos
 * Responsabilidades:
 * - CRUD de filtros
 * - Invalidar cache cuando se modifican filtros
 * - Publicar eventos de auditoría
 */
export class FilterManagementService {

  /**
   * Crear un nuevo filtro
   */
  async create(input: CreateFilterInput, userId?: string): Promise<FilterOutput> {
    try {
      const { filterType, filterValue, isActive = true } = input;

      // Validar campos requeridos
      if (!filterType || !filterValue) {
        return {
          success: false,
          error: 'Missing required fields: filterType, filterValue'
        };
      }

      // Validar filterType
      if (!['league', 'sport', 'country'].includes(filterType)) {
        return {
          success: false,
          error: 'Invalid filterType. Must be: league, sport, or country'
        };
      }

      const transaction = await sequelize.transaction();

      try {
        // Verificar si ya existe (único por tipo+valor)
        const existing = await EventFilter.findOne({
          where: {
            filterType,
            filterValue
          },
          transaction
        });

        if (existing) {
          await transaction.rollback();
          return {
            success: false,
            error: `Filter already exists: ${filterType}=${filterValue}`,
            filter: existing.toJSON()
          };
        }

        // Crear filtro
        const filter = await EventFilter.create({
          filterType,
          filterValue,
          isActive
        }, { transaction });

        // Publicar evento de auditoría
        await OutboxRepository.create({
          aggregateId: filter.id.toString(),
          eventType: 'audit.filters.created',
          payload: {
            filterId: filter.id,
            filterType: filter.filterType,
            filterValue: filter.filterValue,
            isActive: filter.isActive,
            createdBy: userId || 'system',
            timestamp: new Date().toISOString()
          }
        }, transaction);

        await transaction.commit();

        // Invalidar cache
        await EventFilterService.refresh();

        console.log(`[FilterManagement] Filter created: ${filterType}=${filterValue} (active: ${isActive})`);

        return {
          success: true,
          filter: filter.toJSON(),
          message: 'Filter created successfully'
        };

      } catch (error) {
        await transaction.rollback();
        throw error;
      }

    } catch (error) {
      console.error('[FilterManagement] Error creating filter:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Listar todos los filtros
   */
  async list(filterType?: string, isActive?: boolean): Promise<ListFiltersOutput> {
    try {
      const where: any = {};

      if (filterType) {
        if (!['league', 'sport', 'country'].includes(filterType)) {
          return {
            success: false,
            filters: [],
            total: 0
          };
        }
        where.filterType = filterType;
      }

      if (isActive !== undefined) {
        where.isActive = isActive;
      }

      const filters = await EventFilter.findAll({
        where,
        order: [
          ['filterType', 'ASC'],
          ['filterValue', 'ASC']
        ]
      });

      return {
        success: true,
        filters: filters.map(f => f.toJSON()),
        total: filters.length
      };

    } catch (error) {
      console.error('[FilterManagement] Error listing filters:', error);
      return {
        success: false,
        filters: [],
        total: 0
      };
    }
  }

  /**
   * Obtener un filtro por ID
   */
  async getById(id: number): Promise<FilterOutput> {
    try {
      const filter = await EventFilter.findByPk(id);

      if (!filter) {
        return {
          success: false,
          error: `Filter not found with id: ${id}`
        };
      }

      return {
        success: true,
        filter: filter.toJSON()
      };

    } catch (error) {
      console.error('[FilterManagement] Error getting filter:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Actualizar un filtro
   */
  async update(id: number, input: UpdateFilterInput, userId?: string): Promise<FilterOutput> {
    try {
      const { filterValue, isActive } = input;

      // Validar que al menos un campo esté presente
      if (filterValue === undefined && isActive === undefined) {
        return {
          success: false,
          error: 'At least one field must be provided: filterValue, isActive'
        };
      }

      const transaction = await sequelize.transaction();

      try {
        // Buscar filtro
        const filter = await EventFilter.findByPk(id, { transaction });

        if (!filter) {
          await transaction.rollback();
          return {
            success: false,
            error: `Filter not found with id: ${id}`
          };
        }

        // Guardar valores anteriores para auditoría
        const previousValues = {
          filterType: filter.filterType,
          filterValue: filter.filterValue,
          isActive: filter.isActive
        };

        // Actualizar campos
        if (filterValue !== undefined) {
          // Verificar que no exista otro filtro con ese tipo+valor
          const existing = await EventFilter.findOne({
            where: {
              filterType: filter.filterType,
              filterValue
            },
            transaction
          });

          if (existing && existing.id !== id) {
            await transaction.rollback();
            return {
              success: false,
              error: `Filter already exists: ${filter.filterType}=${filterValue}`
            };
          }

          filter.filterValue = filterValue;
        }

        if (isActive !== undefined) {
          filter.isActive = isActive;
        }

        await filter.save({ transaction });

        // Publicar evento de auditoría
        await OutboxRepository.create({
          aggregateId: filter.id.toString(),
          eventType: 'audit.filters.updated',
          payload: {
            filterId: filter.id,
            previousValues,
            newValues: {
              filterType: filter.filterType,
              filterValue: filter.filterValue,
              isActive: filter.isActive
            },
            updatedBy: userId || 'system',
            timestamp: new Date().toISOString()
          }
        }, transaction);

        await transaction.commit();

        // Invalidar cache
        await EventFilterService.refresh();

        console.log(`[FilterManagement] Filter updated: ${filter.id} (${filter.filterType}=${filter.filterValue})`);

        return {
          success: true,
          filter: filter.toJSON(),
          message: 'Filter updated successfully'
        };

      } catch (error) {
        await transaction.rollback();
        throw error;
      }

    } catch (error) {
      console.error('[FilterManagement] Error updating filter:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Eliminar (desactivar) un filtro
   * No borramos físicamente, solo marcamos isActive = false
   */
  async delete(id: number, userId?: string): Promise<FilterOutput> {
    try {
      const transaction = await sequelize.transaction();

      try {
        const filter = await EventFilter.findByPk(id, { transaction });

        if (!filter) {
          await transaction.rollback();
          return {
            success: false,
            error: `Filter not found with id: ${id}`
          };
        }

        // Guardar valores anteriores
        const previousActive = filter.isActive;

        // Desactivar
        filter.isActive = false;
        await filter.save({ transaction });

        // Publicar evento de auditoría
        await OutboxRepository.create({
          aggregateId: filter.id.toString(),
          eventType: 'audit.filters.deleted',
          payload: {
            filterId: filter.id,
            filterType: filter.filterType,
            filterValue: filter.filterValue,
            previousActive,
            deletedBy: userId || 'system',
            timestamp: new Date().toISOString()
          }
        }, transaction);

        await transaction.commit();

        // Invalidar cache
        await EventFilterService.refresh();

        console.log(`[FilterManagement] Filter deleted (deactivated): ${filter.id}`);

        return {
          success: true,
          filter: filter.toJSON(),
          message: 'Filter deleted (deactivated) successfully'
        };

      } catch (error) {
        await transaction.rollback();
        throw error;
      }

    } catch (error) {
      console.error('[FilterManagement] Error deleting filter:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Eliminar físicamente un filtro (solo para testing/admin)
   */
  async hardDelete(id: number, userId?: string): Promise<FilterOutput> {
    try {
      const transaction = await sequelize.transaction();

      try {
        const filter = await EventFilter.findByPk(id, { transaction });

        if (!filter) {
          await transaction.rollback();
          return {
            success: false,
            error: `Filter not found with id: ${id}`
          };
        }

        const filterData = filter.toJSON();

        // Eliminar físicamente
        await filter.destroy({ transaction });

        // Publicar evento de auditoría
        await OutboxRepository.create({
          aggregateId: id.toString(),
          eventType: 'audit.filters.hard_deleted',
          payload: {
            filterId: id,
            filterType: filterData.filterType,
            filterValue: filterData.filterValue,
            deletedBy: userId || 'system',
            timestamp: new Date().toISOString()
          }
        }, transaction);

        await transaction.commit();

        // Invalidar cache
        await EventFilterService.refresh();

        console.log(`[FilterManagement] Filter hard deleted: ${id}`);

        return {
          success: true,
          message: 'Filter permanently deleted'
        };

      } catch (error) {
        await transaction.rollback();
        throw error;
      }

    } catch (error) {
      console.error('[FilterManagement] Error hard deleting filter:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }
}
